"""
LUMEN LOOM - an abstract-art arcade game.

Steer a thread of light with the mouse. Loop the thread back across itself to
weave a closed shape: everything inside is captured and PAINTED onto a
permanent canvas. Dark Voids hunt you - touch one and you lose a life; let one
touch your thread and it gets cut. Enclose a Void to unmake it.

Mouse = steer | Click / Space = pulse (repels voids, pulls nodes) | Esc = quit
"""
import math
import os
import random
import sys
import time

import pygame

W, H = 1100, 720
TRAIL_LIFE = 5.0
SPACING = 6
PULSE_CD = 3.0
PULSE_MAX = 280

pygame.init()
pygame.display.set_caption("LUMEN LOOM")
screen = pygame.display.set_mode((W, H))
canvas = pygame.Surface((W, H))
clock = pygame.time.Clock()
F_BIG = pygame.font.Font(None, 110)
F_MID = pygame.font.Font(None, 40)
F_SM = pygame.font.Font(None, 26)


# ---------------------------------------------------------------- helpers
def col(h, s=0.8, v=1.0):
    c = pygame.Color(0)
    c.hsva = (h % 360, s * 100, v * 100, 100)
    return (c.r, c.g, c.b)


_glow_cache = {}


def glow(radius, color):
    key = (radius, color)
    if key not in _glow_cache:
        s = pygame.Surface((radius * 2, radius * 2))
        for i in range(radius, 0, -2):
            k = (1 - i / radius) ** 2
            pygame.draw.circle(s, (int(color[0] * k), int(color[1] * k), int(color[2] * k)),
                               (radius, radius), i)
        _glow_cache[key] = s
    return _glow_cache[key]


def blit_glow(surf, pos, radius, color):
    surf.blit(glow(radius, color), (pos[0] - radius, pos[1] - radius), special_flags=pygame.BLEND_RGB_ADD)


def seg_inter(p1, p2, p3, p4):
    d = (p2[0] - p1[0]) * (p4[1] - p3[1]) - (p2[1] - p1[1]) * (p4[0] - p3[0])
    if abs(d) < 1e-9:
        return None
    t = ((p3[0] - p1[0]) * (p4[1] - p3[1]) - (p3[1] - p1[1]) * (p4[0] - p3[0])) / d
    u = ((p3[0] - p1[0]) * (p2[1] - p1[1]) - (p3[1] - p1[1]) * (p2[0] - p1[0])) / d
    if 0 <= t <= 1 and 0 <= u <= 1:
        return (p1[0] + t * (p2[0] - p1[0]), p1[1] + t * (p2[1] - p1[1]))
    return None


def in_poly(x, y, poly):
    inside = False
    j = len(poly) - 1
    for i in range(len(poly)):
        xi, yi = poly[i][0], poly[i][1]
        xj, yj = poly[j][0], poly[j][1]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi + 1e-12) + xi:
            inside = not inside
        j = i
    return inside


def area(poly):
    a = 0
    for i in range(len(poly)):
        x1, y1 = poly[i][0], poly[i][1]
        x2, y2 = poly[(i + 1) % len(poly)][0], poly[(i + 1) % len(poly)][1]
        a += x1 * y2 - x2 * y1
    return abs(a) / 2


def edge_pos():
    side = random.choice("tblr")
    if side == "t":
        return random.uniform(0, W), -30
    if side == "b":
        return random.uniform(0, W), H + 30
    if side == "l":
        return -30, random.uniform(0, H)
    return W + 30, random.uniform(0, H)


# ---------------------------------------------------------------- entities
class Node:
    def __init__(self):
        self.x, self.y = random.uniform(80, W - 80), random.uniform(80, H - 80)
        a = random.uniform(0, math.tau)
        sp = random.uniform(20, 55)
        self.vx, self.vy = math.cos(a) * sp, math.sin(a) * sp
        self.hue = random.uniform(0, 360)
        self.sides = random.choice([3, 4, 5, 6])
        self.rot = random.uniform(0, math.tau)
        self.ph = random.uniform(0, 6)
        self.r = 13

    def update(self, dt):
        self.x += self.vx * dt
        self.y += self.vy * dt
        self.rot += dt * 1.5
        if not 40 < self.x < W - 40:
            self.vx *= -1
            self.x = max(41, min(W - 41, self.x))
        if not 40 < self.y < H - 40:
            self.vy *= -1
            self.y = max(41, min(H - 41, self.y))

    def draw(self, surf, t):
        c = col(self.hue)
        r = self.r + math.sin(t * 3 + self.ph) * 2.5
        blit_glow(surf, (self.x, self.y), 34, c)
        pts = [(self.x + math.cos(self.rot + i * math.tau / self.sides) * r,
                self.y + math.sin(self.rot + i * math.tau / self.sides) * r) for i in range(self.sides)]
        pygame.draw.polygon(surf, (255, 255, 255), pts, 2)
        pygame.draw.circle(surf, c, (int(self.x), int(self.y)), 3)


class Void:
    def __init__(self, speed):
        self.x, self.y = edge_pos()
        self.vx = self.vy = 0.0
        self.speed = speed * random.uniform(0.8, 1.2)
        self.r = random.randint(16, 24)
        self.ph = random.uniform(0, 6)

    def update(self, dt, tx, ty):
        a = math.atan2(ty - self.y, tx - self.x) + math.sin(time.time() * 1.3 + self.ph) * 0.7
        k = min(1, dt * 1.6)
        self.vx += (math.cos(a) * self.speed - self.vx) * k
        self.vy += (math.sin(a) * self.speed - self.vy) * k
        self.x += self.vx * dt
        self.y += self.vy * dt

    def draw(self, surf, t):
        p = (int(self.x), int(self.y))
        pygame.draw.circle(surf, (0, 0, 0), p, self.r)
        for i in range(3):
            rr = self.r + 3 + i * 4 + math.sin(t * 4 + self.ph + i) * 2
            pygame.draw.circle(surf, col(270 + i * 25, .8, .55 - i * .12), p, int(rr), 1)


# ---------------------------------------------------------------- painting
PALETTES = [(190, 300, 40), (0, 40, 320), (150, 200, 260), (30, 330, 180), (60, 120, 280)]


def paint_region(poly, hue):
    """Fill the polygon with random abstract art on the permanent canvas."""
    xs = [p[0] for p in poly]
    ys = [p[1] for p in poly]
    x0, y0 = max(0, int(min(xs))), max(0, int(min(ys)))
    x1, y1 = min(W, int(max(xs)) + 1), min(H, int(max(ys)) + 1)
    w, h = x1 - x0, y1 - y0
    if w < 4 or h < 4:
        return
    pal = random.choice(PALETTES)
    pal = [(hue + o) for o in pal]
    art = pygame.Surface((w, h), pygame.SRCALPHA)
    art.fill(col(pal[0], .7, .22) + (235,))
    style = random.choice(["rings", "rays", "mosaic", "waves"])
    cx, cy = random.uniform(0, w), random.uniform(0, h)
    big = max(w, h)
    if style == "rings":
        for i in range(24, 0, -1):
            pygame.draw.circle(art, col(pal[i % 3], .75, .35 + .6 * (i / 24)) + (230,),
                               (cx, cy), i * big / 18)
    elif style == "rays":
        n = random.randint(10, 26)
        for i in range(n):
            a0, a1 = i * math.tau / n, (i + 1) * math.tau / n
            pts = [(cx, cy), (cx + math.cos(a0) * big * 2, cy + math.sin(a0) * big * 2),
                   (cx + math.cos(a1) * big * 2, cy + math.sin(a1) * big * 2)]
            pygame.draw.polygon(art, col(pal[i % 3], .8, .35 + .55 * (i % 2)) + (230,), pts)
    elif style == "mosaic":
        s = random.randint(14, 34)
        for gx in range(0, w, s):
            for gy in range(0, h, s):
                c = col(random.choice(pal) + random.uniform(-15, 15), .75, random.uniform(.3, 1))
                if random.random() < .5:
                    pygame.draw.rect(art, c + (230,), (gx, gy, s, s))
                else:
                    pygame.draw.polygon(art, c + (230,), [(gx, gy), (gx + s, gy), (gx, gy + s)])
    else:
        for i in range(0, h + 20, 7):
            pts = [(x, i + math.sin(x * .03 + i * .08 + cx) * 14) for x in range(0, w + 8, 8)]
            pygame.draw.lines(art, col(pal[(i // 7) % 3], .8, .9) + (240,), False, pts, 4)
    # scattered accent marks
    for _ in range(random.randint(8, 26)):
        c = col(random.choice(pal), .5, 1)
        p = (random.uniform(0, w), random.uniform(0, h))
        k = random.random()
        if k < .4:
            pygame.draw.circle(art, c + (255,), p, random.randint(2, 9), random.choice([0, 1]))
        elif k < .8:
            a = random.uniform(0, math.tau)
            ln = random.uniform(20, 80)
            pygame.draw.line(art, c + (255,), p, (p[0] + math.cos(a) * ln, p[1] + math.sin(a) * ln), 1)
        else:
            pygame.draw.circle(art, (255, 255, 255, 255), p, 2)
    mask = pygame.Surface((w, h), pygame.SRCALPHA)
    local = [(p[0] - x0, p[1] - y0) for p in poly]
    pygame.draw.polygon(mask, (255, 255, 255, 255), local)
    art.blit(mask, (0, 0), special_flags=pygame.BLEND_RGBA_MIN)
    canvas.blit(art, (x0, y0))
    pygame.draw.polygon(canvas, col(hue, .3, 1), [(p[0], p[1]) for p in poly], 2)


# ---------------------------------------------------------------- game
class Game:
    def __init__(self):
        self.state = "title"
        self.stars = [(random.uniform(0, W), random.uniform(0, H), random.uniform(.2, 1)) for _ in range(90)]
        self.best = 0
        self.reset()

    def reset(self):
        canvas.fill((9, 9, 18))
        self.px, self.py = W / 2, H / 2
        self.trail = []        # (x, y, born)
        self.nodes = [Node() for _ in range(7)]
        self.voids = []
        self.parts = []        # [x, y, vx, vy, life, hue]
        self.rings = []        # [x, y, r, hue, kind]
        self.score = 0
        self.lives = 3
        self.inv = 0.0
        self.pulse_t = -PULSE_CD
        self.spawn_t = 2.0
        self.hue = random.uniform(0, 360)
        self.t = 0.0
        self.filled = 0.0
        self.loops = 0
        self.msg = ("", 0.0)
        self.shake = 0.0
        self.saved = None

    # ---- effects
    def burst(self, x, y, hue, n=24, sp=220):
        for _ in range(n):
            a = random.uniform(0, math.tau)
            s = random.uniform(.2, 1) * sp
            self.parts.append([x, y, math.cos(a) * s, math.sin(a) * s, random.uniform(.4, 1.1),
                               hue + random.uniform(-30, 30)])

    def say(self, text):
        self.msg = (text, 1.4)

    # ---- actions
    def pulse(self):
        if self.t - self.pulse_t < PULSE_CD:
            return
        self.pulse_t = self.t
        self.rings.append([self.px, self.py, 10, self.hue, "pulse"])
        for v in self.voids:
            d = math.hypot(v.x - self.px, v.y - self.py) + 1e-6
            if d < PULSE_MAX:
                k = (1 - d / PULSE_MAX) * 700
                v.vx += (v.x - self.px) / d * k
                v.vy += (v.y - self.py) / d * k
        for n in self.nodes:
            d = math.hypot(n.x - self.px, n.y - self.py) + 1e-6
            if d < PULSE_MAX:
                n.vx += (self.px - n.x) / d * 120
                n.vy += (self.py - n.y) / d * 120

    def close_loop(self, poly):
        a = area(poly)
        if a < 1800:
            return False
        caught = [n for n in self.nodes if in_poly(n.x, n.y, poly)]
        killed = [v for v in self.voids if in_poly(v.x, v.y, poly)]
        self.hue = (self.hue + 47) % 360
        paint_region(poly, self.hue)
        self.filled = min(1.0, self.filled + a / (W * H))
        self.loops += 1
        cx = sum(p[0] for p in poly) / len(poly)
        cy = sum(p[1] for p in poly) / len(poly)
        self.rings.append([cx, cy, 10, self.hue, "loop"])
        self.burst(cx, cy, self.hue, 30, 260)
        gain = int(a / 40)
        for n in caught:
            self.burst(n.x, n.y, n.hue, 18)
            self.nodes.remove(n)
        gain += len(caught) ** 2 * 150
        for v in killed:
            self.burst(v.x, v.y, 280, 26, 300)
            self.voids.remove(v)
        gain += len(killed) * 400
        self.score += gain
        self.shake = .25 if killed else .1
        label = f"+{gain}"
        if killed:
            label += f"  VOID UNMADE x{len(killed)}"
        elif len(caught) > 1:
            label += f"  HARMONY x{len(caught)}"
        self.say(label)
        while len(self.nodes) < 6:
            self.nodes.append(Node())
        return True

    def add_point(self, q):
        if self.trail:
            p = self.trail[-1]
            for i in range(0, len(self.trail) - 10):
                hit = seg_inter((p[0], p[1]), q, (self.trail[i][0], self.trail[i][1]),
                                (self.trail[i + 1][0], self.trail[i + 1][1]))
                if hit:
                    poly = [hit] + [(s[0], s[1]) for s in self.trail[i + 1:]] + [q]
                    if self.close_loop(poly):
                        self.trail = [(hit[0], hit[1], self.t), (q[0], q[1], self.t)]
                        return
        self.trail.append((q[0], q[1], self.t))

    # ---- update
    def update(self, dt, mx, my):
        self.t += dt
        if self.state != "play":
            return
        ox, oy = self.px, self.py
        k = min(1, dt * 11)
        self.px += (mx - self.px) * k
        self.py += (my - self.py) * k
        self.px = max(8, min(W - 8, self.px))
        self.py = max(8, min(H - 8, self.py))
        dist = math.hypot(self.px - ox, self.py - oy)
        if not self.trail or math.hypot(self.px - self.trail[-1][0], self.py - self.trail[-1][1]) >= SPACING:
            self.add_point((self.px, self.py))
        self.trail = [s for s in self.trail if self.t - s[2] < TRAIL_LIFE]
        self.hue = (self.hue + dt * 25 + dist * .05) % 360
        self.inv = max(0, self.inv - dt)
        self.shake = max(0, self.shake - dt)

        for n in self.nodes:
            n.update(dt)
            # nodes touched directly are collected for a small bonus
            if math.hypot(n.x - self.px, n.y - self.py) < n.r + 8:
                self.score += 50
                self.burst(n.x, n.y, n.hue, 12, 160)
                self.nodes.remove(n)
                self.nodes.append(Node())
        level = 1 + self.score // 4000
        self.spawn_t -= dt
        if self.spawn_t <= 0 and len(self.voids) < 4 + level * 2:
            self.voids.append(Void(70 + level * 14))
            self.spawn_t = max(1.4, 5.0 - level * .5)

        for v in self.voids[:]:
            v.update(dt, self.px, self.py)
            if self.inv <= 0 and math.hypot(v.x - self.px, v.y - self.py) < v.r + 7:
                self.voids.remove(v)
                self.lives -= 1
                self.inv = 1.6
                self.shake = .45
                self.burst(self.px, self.py, 0, 40, 340)
                self.trail = []
                if self.lives <= 0:
                    self.game_over()
                return
            # voids slice the thread
            for i in range(len(self.trail) - 1, -1, -3):
                s = self.trail[i]
                if (v.x - s[0]) ** 2 + (v.y - s[1]) ** 2 < (v.r + 2) ** 2:
                    self.burst(s[0], s[1], 270, 8, 120)
                    self.trail = self.trail[i + 1:]
                    break

        for r in self.rings:
            r[2] += (700 if r[4] == "loop" else 650) * dt
        self.rings = [r for r in self.rings if r[2] < (500 if r[4] == "loop" else PULSE_MAX)]
        for p in self.parts:
            p[0] += p[2] * dt
            p[1] += p[3] * dt
            p[2] *= .96
            p[3] *= .96
            p[4] -= dt
        self.parts = [p for p in self.parts if p[4] > 0]
        if self.msg[1] > 0:
            self.msg = (self.msg[0], self.msg[1] - dt)

    def game_over(self):
        self.state = "over"
        self.best = max(self.best, self.score)
        out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "gallery")
        os.makedirs(out, exist_ok=True)
        self.saved = os.path.join(out, time.strftime("loom_%Y%m%d_%H%M%S.png"))
        pygame.image.save(canvas, self.saved)

    # ---- draw
    def draw(self):
        t = self.t
        screen.fill((6, 6, 12))
        for x, y, b in self.stars:
            v = int(60 + 60 * math.sin(t * b * 2 + x))
            screen.set_at((int(x), int(y)), (v, v, v + 20))
        ox = oy = 0
        if self.shake > 0:
            ox, oy = random.randint(-6, 6), random.randint(-6, 6)
        view = pygame.Surface((W, H))
        view.blit(canvas, (0, 0))
        dim = pygame.Surface((W, H))
        dim.fill((70, 70, 70))
        view.blit(dim, (0, 0), special_flags=pygame.BLEND_RGB_MULT) if self.state == "title" else None

        for n in self.nodes:
            n.draw(view, t)
        for v in self.voids:
            v.draw(view, t)

        # thread
        L = len(self.trail)
        for i in range(1, L):
            a, b = self.trail[i - 1], self.trail[i]
            life = 1 - (self.t - b[2]) / TRAIL_LIFE
            c = col(self.hue - (L - i) * 2.2, .75, max(.15, life))
            pygame.draw.line(view, c, a[:2], b[:2], 2 + int(3 * life))
            if i % 4 == 0:
                blit_glow(view, b[:2], 10, tuple(int(x * .5) for x in c))

        for r in self.rings:
            f = 1 - r[2] / (500 if r[4] == "loop" else PULSE_MAX)
            c = col(r[3], .6, max(0, f))
            pygame.draw.circle(view, c, (int(r[0]), int(r[1])), int(r[2]), 2)
        for p in self.parts:
            c = col(p[5], .7, min(1, p[4] * 1.5))
            pygame.draw.circle(view, c, (int(p[0]), int(p[1])), max(1, int(p[4] * 3)))

        if self.state == "play":
            blink = self.inv > 0 and int(self.t * 14) % 2 == 0
            if not blink:
                blit_glow(view, (self.px, self.py), 40, col(self.hue))
                pygame.draw.circle(view, (255, 255, 255), (int(self.px), int(self.py)), 6)
        screen.blit(view, (ox, oy), special_flags=pygame.BLEND_RGB_ADD)
        self.hud()

    def txt(self, s, font, color, pos, center=False):
        im = font.render(s, True, color)
        r = im.get_rect()
        if center:
            r.center = pos
        else:
            r.topleft = pos
        screen.blit(im, r)

    def hud(self):
        if self.state == "title":
            self.txt("LUMEN LOOM", F_BIG, col(self.t * 40), (W // 2, 250), True)
            self.txt("weave closed shapes with your thread of light - paint the void", F_MID,
                     (200, 200, 220), (W // 2, 330), True)
            lines = ["Move mouse: steer the thread", "Cross your own thread to close a loop and PAINT it",
                     "Enclose glowing nodes for harmony - enclose Voids to unmake them",
                     "Voids cut your thread and cost a life on contact",
                     "Click / Space: pulse (repel voids, attract nodes)"]
            for i, s in enumerate(lines):
                self.txt(s, F_SM, (150, 155, 180), (W // 2, 400 + i * 28), True)
            if int(self.t * 2) % 2 == 0:
                self.txt("click to begin", F_MID, (255, 255, 255), (W // 2, 590), True)
            return
        self.txt(f"{self.score:,}", F_MID, (255, 255, 255), (20, 14))
        self.txt(f"canvas {self.filled * 100:4.1f}%   loops {self.loops}", F_SM, (150, 155, 180), (22, 48))
        for i in range(self.lives):
            cx = W - 30 - i * 30
            pygame.draw.circle(screen, col(self.hue + i * 40), (cx, 28), 9)
            pygame.draw.circle(screen, (255, 255, 255), (cx, 28), 9, 1)
        cd = max(0, PULSE_CD - (self.t - self.pulse_t)) / PULSE_CD
        pygame.draw.rect(screen, (40, 40, 60), (W // 2 - 60, H - 22, 120, 6))
        pygame.draw.rect(screen, col(200, .6, 1) if cd == 0 else (90, 90, 130),
                         (W // 2 - 60, H - 22, int(120 * (1 - cd)), 6))
        if self.msg[1] > 0:
            c = col(self.hue, .4, 1)
            self.txt(self.msg[0], F_MID, c, (W // 2, 90 - (1.4 - self.msg[1]) * 20), True)
        if self.state == "over":
            shade = pygame.Surface((W, H), pygame.SRCALPHA)
            shade.fill((0, 0, 0, 150))
            screen.blit(shade, (0, 0))
            self.txt("THE LOOM GOES DARK", F_BIG, col(self.t * 40), (W // 2, 270), True)
            self.txt(f"score {self.score:,}    best {self.best:,}    canvas {self.filled * 100:.1f}%",
                     F_MID, (255, 255, 255), (W // 2, 350), True)
            if self.saved:
                self.txt("your painting was saved to gallery/" + os.path.basename(self.saved), F_SM,
                         (170, 175, 200), (W // 2, 395), True)
            if int(self.t * 2) % 2 == 0:
                self.txt("click to weave again", F_MID, (255, 255, 255), (W // 2, 470), True)


def main():
    game = Game()
    autotest = "--autotest" in sys.argv
    if autotest:
        game.state = "play"
    frames = 0
    while True:
        dt = min(clock.tick(60) / 1000, 1 / 30)
        mx, my = pygame.mouse.get_pos()
        if autotest:
            frames += 1
            a = game.t * 2.2
            mx, my = W / 2 + math.cos(a) * 300, H / 2 + math.sin(a * 1.3) * 220
            if frames > 900:
                print("autotest ok", game.score, game.loops, game.state)
                return
            if frames % 200 == 0:
                game.pulse()
        for e in pygame.event.get():
            if e.type == pygame.QUIT or (e.type == pygame.KEYDOWN and e.key == pygame.K_ESCAPE):
                pygame.quit()
                return
            click = e.type == pygame.MOUSEBUTTONDOWN or (e.type == pygame.KEYDOWN and e.key == pygame.K_SPACE)
            if click:
                if game.state == "play":
                    game.pulse()
                else:
                    game.reset()
                    game.state = "play"
        game.update(dt, mx, my)
        game.draw()
        pygame.display.flip()


if __name__ == "__main__":
    main()
