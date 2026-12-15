"""
FreeSeat - Deckenkamera-Simulation (PyBullet)
=============================================

Zeigt, wie FreeSeat in einem echten Wagen zu sitzgenauen Daten kommen koennte:

  1. Ein Wagen wird nach dem echten Sitzplan aus der App aufgebaut (FV-Dosto, Giruno ...).
  2. Fahrgaeste steigen an Halten ein und aus, setzen sich, legen Taschen auf Sitze.
  3. Deckenkameras ueber dem Gang nehmen ein Tiefenbild auf (wie eine 3D-/ToF-Kamera).
  4. Die Auswertung laeuft "im Wagen": pro Sitz wird die Hoehe ueber dem Polster gemessen
        > 0.92 m  -> besetzt (Oberkoerper/Kopf)
        > 0.52 m  -> Gegenstand (Tasche, Jacke)
        sonst     -> frei
  5. Nur dieser Status (frei/besetzt/Gegenstand) wird an die App geschickt - kein Bild.

Die App (http://localhost:4000/freeseat/) zeigt den Status live im Sitzplan.
Sie meldet zurueck, welchen Wagen man gerade anschaut; die Simulation baut dann diesen Wagen auf.

Tasten im PyBullet-Fenster oder im Kamera-Fenster:
  Klick auf Sitz: frei -> Person -> Rucksack -> frei
  H  naechster Halt sofort      A  automatische Halte an/aus      T  Taschen an/aus
  P  Privatsphaere-Ansicht (nur Tiefenbild)      Q / Esc  beenden

Start:  python kamera_sim.py            (mit Fenster)
        python kamera_sim.py --headless (ohne Fenster, nur Server; zum Testen)
"""

import argparse
import json
import math
import os
import random
import sys
import threading
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

import numpy as np
import pybullet as p

HERE = os.path.dirname(os.path.abspath(__file__))
WEB_DIR = os.path.join(HERE, "web")
PLANS_FILE = os.path.join(HERE, "plaene.json")

# Planeinheiten -> Meter (ein Sitz belegt 2 x 2 Einheiten im Plan)
SX = 0.38   # entlang des Wagens
SY = 0.30   # quer zum Wagen
CUSHION_Z = 0.47        # Oberkante Sitzpolster
BACK_TOP = 0.85         # Oberkante Rueckenlehne (unter der Personen-Schwelle)
CAM_Z = 2.25            # Kamerahoehe (Decke)
TH_PERSON = 0.92
TH_OBJECT = 0.52
FREE, TAKEN, BAG = 0, 1, 2
STOPS = ["Winterthur", "Wil SG", "Uzwil", "Flawil", "Gossau SG", "St. Gallen", "Zuerich Flughafen", "Zuerich HB"]

# ----------------------------------------------------------------------------------------------
# Gemeinsamer Zustand fuer den Webserver
# ----------------------------------------------------------------------------------------------
LOCK = threading.Lock()
BOOT = uuid.uuid4().hex[:8]
SHARED = {
    "version": 1,
    "camera": None,         # wird von der Simulation gesetzt
    "pending_view": None,   # Wagenplan, den die App gerade zeigt
    "commands": [],
}


def publish_camera(cam):
    with LOCK:
        SHARED["camera"] = cam
        SHARED["version"] += 1


def state_payload():
    with LOCK:
        return {
            "version": SHARED["version"],
            "active": False,
            "load2nd": None,
            "load1st": None,
            "stopIndex": 0,
            "appState": None,
            "overrides": [],
            "cameraServer": True,
            "cameraBoot": BOOT,
            "camera": SHARED["camera"],
        }


MIME = {
    ".html": "text/html; charset=utf-8", ".js": "application/javascript", ".css": "text/css",
    ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml",
    ".ico": "image/x-icon", ".ttf": "font/ttf", ".woff": "font/woff", ".woff2": "font/woff2", ".map": "application/json",
}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):  # ruhig bleiben
        pass

    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Cache-Control", "no-store")

    def _json(self, code, obj):
        body = json.dumps(obj).encode("utf-8")
        self.send_response(code)
        self._cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/api/state":
            return self._json(200, state_payload())
        if path in ("/", "/freeseat"):
            self.send_response(302)
            self.send_header("Location", "/freeseat/?sim=1")
            self.end_headers()
            return
        if path.startswith("/freeseat/"):
            rel = path[len("/freeseat/"):]
            full = os.path.normpath(os.path.join(WEB_DIR, rel))
            if not full.startswith(os.path.normpath(WEB_DIR)) or not os.path.isfile(full):
                full = os.path.join(WEB_DIR, "index.html")
            if not os.path.isfile(full):
                return self._json(404, {"error": "Web-App fehlt (Ordner web)"})
            with open(full, "rb") as f:
                data = f.read()
            self.send_response(200)
            self._cors()
            self.send_header("Content-Type", MIME.get(os.path.splitext(full)[1].lower(), "application/octet-stream"))
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        self._json(404, {"error": "unbekannt"})

    def do_POST(self):
        path = urlparse(self.path).path
        n = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(min(n, 2_000_000)) if n else b"{}"
        try:
            body = json.loads(raw.decode("utf-8") or "{}")
        except Exception:
            return self._json(400, {"error": "kein JSON"})
        if path == "/api/view":
            seats = body.get("seats") or []
            if not seats:
                return self._json(400, {"error": "keine Sitze"})
            with LOCK:
                SHARED["pending_view"] = body
            return self._json(200, {"ok": True})
        if path == "/api/command":
            with LOCK:
                SHARED["commands"].append(str(body.get("type", "")))
            return self._json(200, {"ok": True})
        self._json(404, {"error": "unbekannt"})


def start_server(port):
    srv = ThreadingHTTPServer(("0.0.0.0", port), Handler)
    th = threading.Thread(target=srv.serve_forever, daemon=True)
    th.start()
    return srv


# ----------------------------------------------------------------------------------------------
# Wagenplan
# ----------------------------------------------------------------------------------------------
def default_view():
    """Ohne App: 2.-Klasse-Wagen des FV-Dosto, Oberdeck (wie im IC 1)."""
    try:
        with open(PLANS_FILE, encoding="utf-8") as f:
            plans = json.load(f)
        raw = plans.get("B5(502)") or next(iter(plans.values()))
        deck = raw.get("upper") or raw["lower"]
        seats = [
            {"n": s["n"], "x": s["x"], "y": s["y"], "r": s.get("r", 0), "c": s.get("c", 2)}
            for s in deck["places"] if s.get("t") == "seat"
        ]
        return {"planKey": "start", "deck": "upper", "label": "Beispielwagen", "name": raw.get("name", ""),
                "w": deck["w"], "h": deck["h"], "seats": seats}
    except Exception:
        seats = []
        for row in range(8):
            for col, yy in enumerate([0, 2, 6, 8]):
                seats.append({"n": str(11 + row * 4 + col), "x": 4 + row * 3, "y": yy, "r": 0 if row % 2 == 0 else 180, "c": 2})
        return {"planKey": "start", "deck": "upper", "label": "Beispielwagen", "name": "Beispiel", "w": 30, "h": 10, "seats": seats}


class Seat:
    def __init__(self, d):
        self.n = str(d["n"])
        self.r = int(d.get("r", 0)) % 360
        self.cx = (d["x"] + 1) * SX
        self.cy = (d["y"] + 1) * SY
        # Richtung von der Lehne zur Sitzvorderkante
        self.fx, self.fy = {0: (1, 0), 180: (-1, 0), 90: (0, 1), 270: (0, -1)}.get(self.r, (1, 0))
        # Polstermitte etwas von der Lehne weg
        self.px = self.cx + self.fx * 0.04
        self.py = self.cy + self.fy * 0.04
        self.occupant = None    # Person
        self.bag = None         # Gegenstand
        self.detected = FREE
        self.visible = False


# ----------------------------------------------------------------------------------------------
# Szene
# ----------------------------------------------------------------------------------------------
def box(half, pos, rgba, yaw=0.0):
    col = p.createCollisionShape(p.GEOM_BOX, halfExtents=half)
    vis = p.createVisualShape(p.GEOM_BOX, halfExtents=half, rgbaColor=rgba)
    return p.createMultiBody(0, col, vis, basePosition=pos, baseOrientation=p.getQuaternionFromEuler([0, 0, yaw]))


SHIRTS = [(0.85, 0.33, 0.20, 1), (0.20, 0.45, 0.80, 1), (0.25, 0.60, 0.35, 1), (0.55, 0.30, 0.65, 1),
          (0.90, 0.70, 0.20, 1), (0.30, 0.30, 0.35, 1), (0.75, 0.75, 0.78, 1), (0.10, 0.55, 0.60, 1)]
SKIN = [(0.96, 0.80, 0.69, 1), (0.85, 0.65, 0.50, 1), (0.60, 0.42, 0.30, 1), (0.40, 0.28, 0.20, 1)]


HIDE = [0.0, -60.0, -5.0]
PERSON_POOL = []
BAG_POOL = []


class Person:
    """Ein Fahrgast als ein einziger Koerper (Rumpf, Kopf und Beine als Glieder) - schnell zu bewegen."""

    def __init__(self):
        shirt = random.choice(SHIRTS)
        skin = random.choice(SKIN)
        self.uid = p.createMultiBody(
            baseMass=0,
            baseCollisionShapeIndex=p.createCollisionShape(p.GEOM_BOX, halfExtents=[0.13, 0.18, 0.29]),
            baseVisualShapeIndex=p.createVisualShape(p.GEOM_BOX, halfExtents=[0.13, 0.18, 0.29], rgbaColor=shirt),
            basePosition=HIDE,
            linkMasses=[0, 0],
            linkCollisionShapeIndices=[p.createCollisionShape(p.GEOM_SPHERE, radius=0.11),
                                       p.createCollisionShape(p.GEOM_BOX, halfExtents=[0.09, 0.15, 0.27])],
            linkVisualShapeIndices=[p.createVisualShape(p.GEOM_SPHERE, radius=0.11, rgbaColor=skin),
                                    p.createVisualShape(p.GEOM_BOX, halfExtents=[0.09, 0.15, 0.27], rgbaColor=(0.18, 0.2, 0.3, 1))],
            linkPositions=[[0, 0, 0.41], [0, 0, -0.55]],
            linkOrientations=[[0, 0, 0, 1], [0, 0, 0, 1]],
            linkInertialFramePositions=[[0, 0, 0], [0, 0, 0]],
            linkInertialFrameOrientations=[[0, 0, 0, 1], [0, 0, 0, 1]],
            linkParentIndices=[0, 0],
            linkJointTypes=[p.JOINT_FIXED, p.JOINT_FIXED],
            linkJointAxis=[[0, 0, 1], [0, 0, 1]],
        )
        self.reset()

    def reset(self):
        self.x, self.y, self.sitting = 0.0, 0.0, False
        self.path = []          # Liste von (x, y, sitzen_am_ende)
        self.seat = None
        self.leaving = False
        self.bag_seat = None
        self.want_bag = False

    @staticmethod
    def get():
        per = PERSON_POOL.pop() if PERSON_POOL else Person()
        per.reset()
        return per

    def place(self, x, y, sitting):
        self.x, self.y, self.sitting = x, y, sitting
        z = CUSHION_Z + 0.31 if sitting else 1.0
        p.resetBasePositionAndOrientation(self.uid, [x, y, z], [0, 0, 0, 1])

    def remove(self):
        p.resetBasePositionAndOrientation(self.uid, HIDE, [0, 0, 0, 1])
        PERSON_POOL.append(self)


BAG_TYPES = [([0.15, 0.12, 0.2], (0.15, 0.15, 0.18, 1)), ([0.15, 0.12, 0.2], (0.6, 0.15, 0.15, 1)),
             ([0.15, 0.12, 0.2], (0.1, 0.35, 0.55, 1)), ([0.18, 0.08, 0.12], (0.45, 0.3, 0.18, 1)),
             ([0.18, 0.08, 0.12], (0.1, 0.1, 0.1, 1)), ([0.2, 0.17, 0.04], (0.2, 0.25, 0.4, 1))]
BAG_HALFZ = {}


def new_bag():
    half, rgba = random.choice(BAG_TYPES)
    uid = p.createMultiBody(0, p.createCollisionShape(p.GEOM_BOX, halfExtents=half),
                            p.createVisualShape(p.GEOM_BOX, halfExtents=half, rgbaColor=rgba), basePosition=HIDE)
    BAG_HALFZ[uid] = half[2]
    return uid


def make_bag(seat):
    uid = BAG_POOL.pop(random.randrange(len(BAG_POOL))) if BAG_POOL else new_bag()
    p.resetBasePositionAndOrientation(uid, [seat.px, seat.py, CUSHION_Z + BAG_HALFZ[uid]],
                                      p.getQuaternionFromEuler([0, 0, random.uniform(-0.5, 0.5)]))
    return uid


def drop_bag(uid):
    p.resetBasePositionAndOrientation(uid, HIDE, [0, 0, 0, 1])
    BAG_POOL.append(uid)


class Coach:
    def __init__(self, view, gui):
        self.view = view
        self.gui = gui
        p.resetSimulation()
        if gui:
            p.removeAllUserDebugItems()
            p.configureDebugVisualizer(p.COV_ENABLE_RENDERING, 0)
        p.configureDebugVisualizer(p.COV_ENABLE_GUI, 0) if gui else None
        self.L = (view["w"] + 2) * SX
        self.B = max(view["h"] + 2, 10) * SY
        self.seats = [Seat(s) for s in view["seats"]]
        ys = sorted({round(s.cy, 2) for s in self.seats})
        gaps = [(ys[i + 1] - ys[i], (ys[i + 1] + ys[i]) / 2) for i in range(len(ys) - 1)]
        self.aisle = max(gaps)[1] if gaps else self.B / 2
        self.doors = [0.35, self.L - 0.35]
        PERSON_POOL.clear()
        BAG_POOL.clear()
        BAG_HALFZ.clear()
        self._build()
        for _ in range(len(self.seats) + 12):
            PERSON_POOL.append(Person())
        for _ in range(len(self.seats) // 2 + 6):
            BAG_POOL.append(new_bag())
        self.persons = []
        self.cams = self._cameras()

    def _build(self):
        L, B = self.L, self.B
        box([L / 2, B / 2, 0.02], [L / 2, B / 2, -0.02], (0.82, 0.83, 0.85, 1))
        box([L / 2, 0.3, 0.005], [L / 2, self.aisle, 0.002], (0.62, 0.64, 0.68, 1))       # Gang
        box([L / 2, 0.03, 0.55], [L / 2, -0.03, 0.55], (0.08, 0.13, 0.24, 0.35))          # Seitenwand
        box([L / 2, 0.03, 0.55], [L / 2, B + 0.03, 0.55], (0.08, 0.13, 0.24, 0.35))
        for s in self.seats:
            yaw = 0.0 if s.fx else math.pi / 2
            # Polster
            s.bodies = [box([0.22, 0.24, 0.05], [s.px, s.py, CUSHION_Z - 0.05], (0.13, 0.25, 0.45, 1), yaw),
                        box([0.05, 0.05, (CUSHION_Z - 0.1) / 2], [s.px, s.py, (CUSHION_Z - 0.1) / 2], (0.3, 0.3, 0.32, 1))]
            # Lehne an der Rueckseite
            bx = s.cx - s.fx * 0.27
            by = s.cy - s.fy * 0.27
            s.bodies.append(box([0.04, 0.24, (BACK_TOP - CUSHION_Z) / 2], [bx, by, (BACK_TOP + CUSHION_Z) / 2], (0.11, 0.21, 0.4, 1), yaw))

    def _cameras(self):
        vfov, aspect, w, h = 80.0, 4 / 3, 192, 144
        dist = CAM_Z - CUSHION_Z
        span = 2 * math.tan(math.radians(vfov) / 2) * aspect * dist * 0.92
        n = max(1, int(math.ceil((self.L - 0.6) / span)))
        cams = []
        for i in range(n):
            x = (i + 0.5) * self.L / n
            eye, target = [x, self.aisle, CAM_Z], [x, self.aisle, 0.0]
            view = p.computeViewMatrix(eye, target, [0, 1, 0])
            proj = p.computeProjectionMatrixFOV(vfov, aspect, 0.1, 5.0)
            V = np.array(view).reshape(4, 4, order="F")
            P = np.array(proj).reshape(4, 4, order="F")
            cams.append({"x": x, "view": view, "proj": proj, "inv": np.linalg.inv(P @ V), "PV": P @ V, "w": w, "h": h})
            if self.gui:
                box([0.08, 0.08, 0.04], [x, self.aisle, CAM_Z + 0.04], (0.05, 0.05, 0.05, 1))
                c = [x, self.aisle, CAM_Z]
                for dx, dy in ((1, 1), (1, -1), (-1, 1), (-1, -1)):
                    p.addUserDebugLine(c, [x + dx * span / 2, self.aisle + dy * self.B / 2, CUSHION_Z], [0.99, 0.64, 0.07], 1.0)
        # Sitz -> zustaendige Kamera (naechste)
        for s in self.seats:
            s.cam = min(range(n), key=lambda k: abs(cams[k]["x"] - s.cx))
        return cams

    # --- Fahrgaeste -------------------------------------------------------------------------
    def free_seats(self):
        taken = {id(s) for s in self.seats if s.occupant or s.bag}
        return [s for s in self.seats if id(s) not in taken]

    def neighbour(self, s):
        best, bd = None, 9
        for o in self.seats:
            if o is s or abs(o.cx - s.cx) > 0.05:
                continue
            d = abs(o.cy - s.cy)
            if d < bd and (o.cy - self.aisle) * (s.cy - self.aisle) > 0:
                best, bd = o, d
        return best if bd < 0.7 else None

    def seat_now(self, s, bags):
        per = Person.get()
        per.seat = s
        s.occupant = per
        per.place(s.px, s.py, True)
        nb = self.neighbour(s)
        if bags and nb and not nb.occupant and not nb.bag and random.random() < 0.28:
            nb.bag = make_bag(nb)
            per.bag_seat = nb
        self.persons.append(per)

    def fill(self, share, bags):
        free = self.free_seats()
        random.shuffle(free)
        for s in free[: int(len(self.seats) * share)]:
            if not s.occupant and not s.bag:
                self.seat_now(s, bags)

    def board(self, k, bags):
        for _ in range(k):
            free = self.free_seats()
            if not free:
                return
            window = [s for s in free if abs(s.cy - self.aisle) > 0.75]
            s = random.choice(window if window and random.random() < 0.7 else free)
            per = Person.get()
            door = min(self.doors, key=lambda d: abs(d - s.cx))
            per.place(door, self.aisle, False)
            per.path = [(s.cx, self.aisle, False), (s.px, s.py, True)]
            per.seat = s
            s.occupant = per   # Platz reserviert fuer die Person, Kamera sieht ihn erst wenn sie sitzt
            per.want_bag = bags and random.random() < 0.28
            self.persons.append(per)

    def alight(self, k):
        seated = [q for q in self.persons if q.sitting and not q.leaving]
        random.shuffle(seated)
        for per in seated[:k]:
            per.leaving = True
            door = min(self.doors, key=lambda d: abs(d - per.x))
            per.path = [(per.x, self.aisle, False), (door, self.aisle, False)]
            if per.bag_seat and per.bag_seat.bag is not None:
                drop_bag(per.bag_seat.bag)
                per.bag_seat.bag = None
                per.bag_seat = None
            per.seat.occupant = None
            per.seat = None

    def move(self, dt):
        speed = 1.3
        done = []
        for per in self.persons:
            if not per.path:
                continue
            tx, ty, sit = per.path[0]
            dx, dy = tx - per.x, ty - per.y
            d = math.hypot(dx, dy)
            step = speed * dt
            if d <= step:
                per.place(tx, ty, sit)
                per.path.pop(0)
                if not per.path:
                    if per.leaving:
                        done.append(per)
                    elif getattr(per, "want_bag", False):
                        nb = self.neighbour(per.seat)
                        if nb and not nb.occupant and not nb.bag:
                            nb.bag = make_bag(nb)
                            per.bag_seat = nb
            else:
                per.place(per.x + dx / d * step, per.y + dy / d * step, False)
        for per in done:
            per.remove()
            self.persons.remove(per)

    def seat_for_body(self, body):
        for st in self.seats:
            if body in getattr(st, "bodies", []) or (st.bag is not None and body == st.bag):
                return st
            if st.occupant is not None and body == st.occupant.uid:
                return st
        return None

    def cycle_seat(self, st):
        """Klick auf einen Sitz: frei -> Person -> Rucksack -> frei."""
        if st.occupant is not None and st.occupant.sitting and not st.occupant.path:
            per = st.occupant
            if per.bag_seat and per.bag_seat.bag is not None:
                drop_bag(per.bag_seat.bag)
                per.bag_seat.bag = None
            per.remove()
            self.persons.remove(per)
            st.occupant = None
            st.bag = make_bag(st)
            st.manual_bag = True
        elif st.bag is not None and st.occupant is None:
            drop_bag(st.bag)
            st.bag = None
            for per in self.persons:
                if per.bag_seat is st:
                    per.bag_seat = None
        elif st.occupant is None:
            per = Person.get()
            per.seat = st
            st.occupant = per
            per.place(st.px, st.py, True)
            self.persons.append(per)
        return st

    def toggle_bags(self, on):
        for per in self.persons:
            if not on and per.bag_seat and per.bag_seat.bag is not None:
                drop_bag(per.bag_seat.bag)
                per.bag_seat.bag = None
                per.bag_seat = None

    # --- Kamera-Auswertung --------------------------------------------------------------------
    def sense(self):
        """Tiefenbild wie eine 3D-/ToF-Deckenkamera: ein Messstrahl pro Bildpunkt (64 x 48 pro Kamera).
        Jeder gemessene Punkt wird dem Sitz zugeordnet, ueber dessen Sitzflaeche er liegt.
        Pro Sitz: mehrere hohe Punkte (> 0.92 m) = Person, nur niedrige (> 0.52 m) = Gegenstand."""
        p.performCollisionDetection()
        gw, gh = 48, 36
        if not hasattr(self, "_rays"):
            xs = (np.arange(gw) + 0.5) / gw * 2 - 1
            ys = 1 - (np.arange(gh) + 0.5) / gh * 2
            X, Y = np.meshgrid(xs, ys)
            starts, ends = [], []
            for cam in self.cams:
                near = np.stack([X, Y, -np.ones_like(X), np.ones_like(X)], -1).reshape(-1, 4) @ cam["inv"].T
                far = np.stack([X, Y, np.ones_like(X), np.ones_like(X)], -1).reshape(-1, 4) @ cam["inv"].T
                starts.append(near[:, :3] / near[:, 3:4])
                ends.append(far[:, :3] / far[:, 3:4])
            self._cam_seats = [[i for i, st in enumerate(self.seats) if st.cam == ci] for ci in range(len(self.cams))]
            self._seat_xy = np.array([[st.px, st.py] for st in self.seats]) if self.seats else np.zeros((0, 2))
            # Nur Strahlen behalten, die ueber eine Sitzflaeche gehen (spart Rechenzeit)
            S, E, owner = [], [], []
            for ci in range(len(self.cams)):
                a0, b0 = starts[ci], ends[ci]
                keep = np.zeros(len(a0), bool)
                sxy = self._seat_xy[self._cam_seats[ci]]
                if len(sxy):
                    for zz in (CUSHION_Z, 0.9, 1.3):
                        t = (zz - a0[:, 2]) / (b0[:, 2] - a0[:, 2])
                        q = a0[:, :2] + (b0[:, :2] - a0[:, :2]) * t[:, None]
                        dd = np.abs(q[:, None, :] - sxy[None, :, :])
                        keep |= ((dd[:, :, 0] < 0.3) & (dd[:, :, 1] < 0.3)).any(1)
                S.append(a0[keep]); E.append(b0[keep]); owner.append(np.full(keep.sum(), ci))
            self._starts = np.vstack(S).tolist()
            self._ends = np.vstack(E).tolist()
            self._owner = np.concatenate(owner)
        hits = []
        for i in range(0, len(self._starts), 16000):
            hits.extend(p.rayTestBatch(self._starts[i:i + 16000], self._ends[i:i + 16000], numThreads=0))
        uid = np.fromiter((h[0] for h in hits), int, len(hits))
        pts = np.array([h[3] for h in hits], float)
        pts[uid < 0] = np.nan
        n = len(self.seats)
        c_all = np.zeros(n, int); c_high = np.zeros(n, int); c_obj = np.zeros(n, int)
        for ci, idx in enumerate(self._cam_seats):
            if not idx:
                continue
            P = pts[self._owner == ci]
            P = P[~np.isnan(P[:, 0]) & (P[:, 2] > CUSHION_Z - 0.03)]
            if not len(P):
                continue
            sxy = self._seat_xy[idx]
            d = np.abs(P[:, None, :2] - sxy[None, :, :])
            inside = (d[:, :, 0] < 0.25) & (d[:, :, 1] < 0.25)
            z = P[:, 2:3]
            c_all[idx] += inside.sum(0)
            c_high[idx] += (inside & (z > TH_PERSON)).sum(0)
            c_obj[idx] += (inside & (z > TH_OBJECT)).sum(0)
        for i, st in enumerate(self.seats):
            if c_all[i] < 3:
                st.visible = False     # verdeckt: letzten Wert behalten
                continue
            st.visible = True
            st.detected = TAKEN if c_high[i] >= 2 else BAG if c_obj[i] >= 2 else FREE

    def render_cam(self, ci, renderer):
        cam = self.cams[ci]
        w, h = cam["w"], cam["h"]
        _, _, rgb, _, _ = p.getCameraImage(w, h, cam["view"], cam["proj"], renderer=renderer,
                                           flags=p.ER_NO_SEGMENTATION_MASK)
        return np.reshape(np.array(rgb, dtype=np.uint8), (h, w, 4))[:, :, :3]

    def seat_poly(self, s):
        if not hasattr(s, "_poly"):
            s._poly = np.array(self.seat_pixels(s), float)
        return s._poly

    def seat_pixels(self, s):
        cam = self.cams[s.cam]
        hx, hy = (0.2, 0.22) if s.fx else (0.22, 0.2)
        pts = []
        for dx, dy in ((-hx, -hy), (hx, -hy), (hx, hy), (-hx, hy)):
            v = cam["PV"] @ np.array([s.px + dx, s.py + dy, CUSHION_Z, 1.0])
            v = v[:3] / v[3]
            pts.append((int((v[0] + 1) / 2 * cam["w"]), int((1 - v[1]) / 2 * cam["h"])))
        return pts


# ----------------------------------------------------------------------------------------------
# Kamera-Fenster (OpenCV)
# ----------------------------------------------------------------------------------------------
COLORS_BGR = {FREE: (74, 158, 46), TAKEN: (69, 69, 214), BAG: (76, 201, 242)}
NAMES = {FREE: "frei", TAKEN: "besetzt", BAG: "Gegenstand"}


PANEL_HITS = []   # (Polygon im Kamera-Fenster, Sitz) fuer Mausklicks
STRIP_HITS = []   # (x0, x1, y0, y1, Kamera) fuer Klicks auf den Wagenplan
PANEL_W, CAM_W, CAM_H, HEAD_H, STRIP_H = 960, 640, 480, 78, 150


def draw_panel(cv2, coach, sel, rgb, privacy, info):
    """Ein grosses Kamerabild (wie ein Sicherheitsmonitor) + rechts Legende + unten der ganze Wagen."""
    global PANEL_HITS, STRIP_HITS
    cam = coach.cams[sel]
    W = PANEL_W
    out = np.full((HEAD_H + CAM_H + STRIP_H, W, 3), (246, 243, 241), np.uint8)
    # Kopf
    out[:HEAD_H] = (61, 33, 20)
    cv2.putText(out, "FreeSeat Deckenkamera - Auswertung im Wagen", (14, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (255, 255, 255), 2, cv2.LINE_AA)
    cv2.putText(out, info, (14, 60), cv2.FONT_HERSHEY_SIMPLEX, 0.52, (220, 225, 235), 1, cv2.LINE_AA)
    # Kamerabild
    sx, sy = CAM_W / cam["w"], CAM_H / cam["h"]
    if privacy or rgb is None:
        img = np.full((CAM_H, CAM_W, 3), 36, np.uint8)
    else:
        img = cv2.resize(cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR), (CAM_W, CAM_H), interpolation=cv2.INTER_LINEAR)
    ov = img.copy()
    hits = []
    for st in coach.seats:
        if st.cam != sel:
            continue
        pts = (coach.seat_poly(st) * [sx, sy]).astype(np.int32)
        col = COLORS_BGR[st.detected]
        if privacy or st.detected != FREE:
            cv2.fillPoly(ov, [pts], col)
        cv2.polylines(img, [pts], True, col, 3, cv2.LINE_AA)
        hits.append((pts, st))
    img = cv2.addWeighted(ov, 0.8 if privacy else 0.3, img, 0.2 if privacy else 0.7, 0)
    for pts, st in hits:
        c = pts.mean(axis=0).astype(int)
        cv2.putText(img, st.n, (c[0] - 16, c[1] + 7), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0, 0, 0), 3, cv2.LINE_AA)
        cv2.putText(img, st.n, (c[0] - 16, c[1] + 7), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 1, cv2.LINE_AA)
    cv2.rectangle(img, (0, 0), (CAM_W - 1, CAM_H - 1), (17, 163, 252), 2)
    cv2.putText(img, f"KAMERA {sel + 1}/{len(coach.cams)}", (12, 28), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (255, 255, 255), 2, cv2.LINE_AA)
    cv2.circle(img, (CAM_W - 22, 22), 8, (40, 40, 220), -1)
    out[HEAD_H:HEAD_H + CAM_H, :CAM_W] = img
    PANEL_HITS = [(pts + np.array([0, HEAD_H]), st) for pts, st in hits]
    # Legende rechts
    x0 = CAM_W + 18
    y = HEAD_H + 34
    cv2.putText(out, "Was die Kamera erkennt", (x0, y), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (61, 33, 20), 2, cv2.LINE_AA)
    cnt = {k: sum(1 for st in coach.seats if st.detected == k) for k in (FREE, TAKEN, BAG)}
    for i, (k, lab) in enumerate(((FREE, "frei"), (TAKEN, "besetzt (Person)"), (BAG, "Gegenstand"))):
        yy = y + 34 + i * 34
        cv2.rectangle(out, (x0, yy - 18), (x0 + 22, yy + 4), COLORS_BGR[k], -1)
        cv2.putText(out, f"{lab}: {cnt[k]}", (x0 + 32, yy), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (40, 40, 40), 1, cv2.LINE_AA)
    lines = ["Hoehe ueber dem Polster:", "  > 0.92 m  = Person", "  > 0.52 m  = Gegenstand", "",
             "Ausgewertet im Wagen.", "An die App geht nur", "der Status, kein Bild.", "",
             "Klick auf Sitz:", "  frei > Person > Rucksack", "Wagenplan unten anklicken", "  = Kamera wechseln",
             "H Halt   A Auto-Halte", "P Ansicht   Q Ende"]
    for i, t in enumerate(lines):
        cv2.putText(out, t, (x0, y + 150 + i * 22), cv2.FONT_HERSHEY_SIMPLEX, 0.47, (70, 70, 70), 1, cv2.LINE_AA)
    # Wagenplan unten (ganzer Wagen von oben)
    top = HEAD_H + CAM_H
    m = 14
    L, B = coach.L, coach.B
    k = (W - 2 * m) / L
    kb = (STRIP_H - 2 * m - 18) / B
    oy = top + m + 18
    cv2.putText(out, "Ganzer Wagen (Klick = Kamera waehlen)", (m, top + 20), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (61, 33, 20), 1, cv2.LINE_AA)
    cv2.rectangle(out, (m, oy), (int(m + L * k), int(oy + B * kb)), (210, 205, 200), -1)
    STRIP_HITS = []
    n = len(coach.cams)
    for ci, c in enumerate(coach.cams):
        xa = int(m + (ci / n) * L * k)
        xb = int(m + ((ci + 1) / n) * L * k)
        if ci == sel:
            cv2.rectangle(out, (xa, oy - 4), (xb, int(oy + B * kb) + 4), (17, 163, 252), 2)
        STRIP_HITS.append((xa, xb, oy - 6, int(oy + B * kb) + 6, ci))
    for st in coach.seats:
        cx, cy = int(m + st.cx * k), int(oy + st.cy * kb)
        hw, hh = max(3, int(0.2 * k)), max(3, int(0.2 * kb))
        cv2.rectangle(out, (cx - hw, cy - hh), (cx + hw, cy + hh), COLORS_BGR[st.detected], -1)
    return out


def mouse_ray(mx, my):
    """Mausklick im PyBullet-Fenster -> getroffener Koerper."""
    w, h, view, proj, _, _, _, _, _, _, dist, target = p.getDebugVisualizerCamera()
    V = np.array(view).reshape(4, 4, order="F")
    P = np.array(proj).reshape(4, 4, order="F")
    inv = np.linalg.inv(P @ V)
    x = 2 * mx / w - 1
    y = 1 - 2 * my / h
    a = inv @ np.array([x, y, -1, 1.0])
    b = inv @ np.array([x, y, 1, 1.0])
    a, b = a[:3] / a[3], b[:3] / b[3]
    res = p.rayTest(a.tolist(), b.tolist())
    return res[0][0] if res and res[0][0] >= 0 else None


# ----------------------------------------------------------------------------------------------
# Hauptschleife
# ----------------------------------------------------------------------------------------------
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--headless", action="store_true", help="ohne Fenster (Test)")
    ap.add_argument("--port", type=int, default=4000)
    ap.add_argument("--halt", type=float, default=30.0, help="Sekunden zwischen zwei Halten (mit A einschalten)")
    ap.add_argument("--fuellung", type=float, default=0.4, help="Anteil besetzter Sitze beim Start")
    ap.add_argument("--auto", action="store_true", help="automatische Halte von Anfang an")
    ap.add_argument("--no-browser", action="store_true")
    ap.add_argument("--laufzeit", type=float, default=0, help="nach N Sekunden beenden (Test)")
    a = ap.parse_args()

    gui = not a.headless
    if gui:
        p.connect(p.GUI, options="--width=950 --height=700")
        p.configureDebugVisualizer(p.COV_ENABLE_GUI, 0)
        p.configureDebugVisualizer(p.COV_ENABLE_SHADOWS, 0)
        p.configureDebugVisualizer(p.COV_ENABLE_RGB_BUFFER_PREVIEW, 0)
        p.configureDebugVisualizer(p.COV_ENABLE_DEPTH_BUFFER_PREVIEW, 0)
        p.configureDebugVisualizer(p.COV_ENABLE_SEGMENTATION_MARK_PREVIEW, 0)
    else:
        p.connect(p.DIRECT)
    renderer = p.ER_BULLET_HARDWARE_OPENGL if gui else p.ER_TINY_RENDERER

    cv2 = None
    if gui:
        try:
            import cv2 as _cv2
            cv2 = _cv2
        except Exception:
            print("Hinweis: opencv-python fehlt, Kamera-Fenster wird nicht gezeigt.")

    start_server(a.port)
    url = f"http://localhost:{a.port}/freeseat/?sim=1"
    print("=" * 70)
    print(" FreeSeat Deckenkamera-Simulation laeuft")
    print(f" App mit Kamera-Daten:  {url}")
    print(" In der App Verbindung suchen und Zug oeffnen: der gewaehlte Wagen wird hier aufgebaut.")
    print(" Im Kamera-Fenster auf einen Sitz klicken: frei -> Person -> Rucksack -> frei")
    print(" Tasten: H = Halt, A = automatische Halte, P = Ansicht, Q = Ende")
    print("=" * 70)
    if gui and not a.no_browser:
        try:
            import webbrowser
            webbrowser.open(url)
        except Exception:
            pass

    def set_view(c, ci=0):
        if gui and c.cams:
            p.resetDebugVisualizerCamera(cameraDistance=5.0, cameraYaw=40, cameraPitch=-48,
                                         cameraTargetPosition=[c.cams[ci]["x"], c.B / 2, 0.4])

    def build(v):
        c = Coach(v, gui)
        c.fill(a.fuellung, True)
        if gui:
            p.configureDebugVisualizer(p.COV_ENABLE_RENDERING, 1)
        set_view(c)
        c.sense()
        return c

    view = default_view()
    coach = build(view)
    bags = True
    privacy = False
    auto = a.auto
    stop_i = 0
    next_halt = time.time() + a.halt
    clicks = []
    sel = 0
    cam_rgb = None
    t_sense = t_img = t_panel = t_pub = 0.0
    t0 = last = time.time()
    win = "FreeSeat Deckenkamera"

    def on_mouse(event, x, y, flags, param):
        if event == 1:   # cv2.EVENT_LBUTTONDOWN
            clicks.append((x, y))

    while True:
        now = time.time()
        dt = min(0.1, now - last)
        last = now
        if a.laufzeit and now - t0 > a.laufzeit:
            break

        with LOCK:
            pv = SHARED["pending_view"]
            SHARED["pending_view"] = None
            cmds = SHARED["commands"][:]
            SHARED["commands"].clear()
        if pv and (pv.get("planKey"), pv.get("deck"), pv.get("label")) != (view.get("planKey"), view.get("deck"), view.get("label")):
            view = pv
            coach = build(view)
            sel = 0
            cam_rgb = None
            print(f"Wagen aus der App: {view.get('label')} ({view.get('name')}, {view.get('deck')}) - {len(coach.seats)} Sitze, {len(coach.cams)} Kameras")
            if cv2 is not None:
                try:
                    cv2.destroyWindow(win)
                except Exception:
                    pass
                main._win = False

        keys = set(c[:1].lower() for c in cmds if c)
        changed = False
        if gui:
            for k, st in p.getKeyboardEvents().items():
                if st & p.KEY_WAS_TRIGGERED and 0 < k < 256:
                    keys.add(chr(k).lower())
            for e in p.getMouseEvents():
                if e[0] == 2 and e[3] == 0 and (e[4] & p.KEY_WAS_TRIGGERED):
                    hit = mouse_ray(e[1], e[2])
                    st = coach.seat_for_body(hit) if hit is not None else None
                    if st is not None:
                        coach.cycle_seat(st)
                        changed = True
        while clicks:
            x, y = clicks.pop(0)
            done = False
            for poly, st in PANEL_HITS:
                if cv2 is not None and cv2.pointPolygonTest(poly.astype(np.int32), (float(x), float(y)), False) >= 0:
                    coach.cycle_seat(st)
                    changed = done = True
                    break
            if not done:
                for xa, xb, ya, yb, ci in STRIP_HITS:
                    if xa <= x <= xb and ya <= y <= yb:
                        sel = ci
                        cam_rgb = None
                        set_view(coach, sel)
                        changed = True
                        break

        if "q" in keys or "\x1b" in keys:
            break
        if "t" in keys:
            bags = not bags
            coach.toggle_bags(bags)
            changed = True
        if "p" in keys:
            privacy = not privacy
        for d in "123456789":
            if d in keys and int(d) <= len(coach.cams):
                sel = int(d) - 1
                cam_rgb = None
                set_view(coach, sel)
                changed = True
        if "a" in keys:
            auto = not auto
            next_halt = now + a.halt
            print("Automatische Halte:", "an" if auto else "aus")
        if "h" in keys or (auto and now >= next_halt):
            stop_i = (stop_i + 1) % len(STOPS)
            n = len(coach.seats)
            coach.alight(random.randint(max(1, int(n * 0.08)), max(2, int(n * 0.2))))
            coach.board(random.randint(max(1, int(n * 0.08)), max(2, int(n * 0.22))), bags)
            next_halt = now + a.halt

        walking = any(per.path for per in coach.persons)
        coach.move(dt)

        # Auswertung: sofort nach einem Klick, sonst alle 0.4 s (beim Gehen) bzw. 1 s
        if changed or now - t_sense > (0.4 if walking else 1.0):
            t_sense = now
            coach.sense()
            t_pub = 0
        if now - t_pub > 0.5:
            t_pub = now
            stamp = time.strftime("%H:%M:%S")
            publish_camera({
                "planKey": view.get("planKey"), "deck": view.get("deck"), "label": view.get("label"),
                "cameras": len(coach.cams), "time": stamp,
                "seats": {st.n: st.detected for st in coach.seats},
            })
            if a.headless and int(now - t0) % 5 == 0:
                cnt = [sum(1 for st in coach.seats if st.detected == k) for k in (FREE, TAKEN, BAG)]
                print(f"{view.get('label')}  frei {cnt[0]}  besetzt {cnt[1]}  Gegenstand {cnt[2]}  {stamp}")

        if cv2 is not None:
            if not privacy and now - t_img > 0.15 and coach.cams:
                t_img = now
                cam_rgb = coach.render_cam(sel, renderer)
            if now - t_panel > 0.15 or changed:
                t_panel = now
                info = (f"{view.get('label')} - {str(view.get('name', ''))[:38]}   Halt: {STOPS[stop_i]}   "
                        f"Auto-Halte {'an' if auto else 'aus'}   {time.strftime('%H:%M:%S')}")
                panel = draw_panel(cv2, coach, sel, cam_rgb, privacy, info)
                try:
                    if not getattr(main, "_win", False):
                        cv2.namedWindow(win, cv2.WINDOW_AUTOSIZE)
                        cv2.moveWindow(win, 960, 0)
                        cv2.setMouseCallback(win, on_mouse)
                        main._win = True
                    cv2.imshow(win, panel)
                except Exception as e:
                    print("Kamera-Fenster nicht moeglich:", e)
                    cv2 = None
            if cv2 is not None:
                k = cv2.waitKey(1) & 0xFF
                if k in (ord("q"), 27):
                    break
                if k in (ord("p"), ord("h"), ord("t"), ord("a")) or ord("1") <= k <= ord("9"):
                    with LOCK:
                        SHARED["commands"].append(chr(k))
        time.sleep(1 / 90 if gui else 0.02)

    p.disconnect()


if __name__ == "__main__":
    main()
