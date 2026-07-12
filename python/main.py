from fastapi import FastAPI
from fastapi.responses import Response
from pydantic import BaseModel
from PIL import Image, ImageDraw, ImageFont
import io

app = FastAPI()


class WelcomeRequest(BaseModel):
    username: str
    avatar: str = ""
    server: str = "Server"


class RankCardRequest(BaseModel):
    username: str
    avatar: str = ""
    level: int = 0
    xp: int = 0
    nextXp: int = 100
    prestige: int = 0


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/welcome")
def welcome_image(req: WelcomeRequest):
    img = Image.new("RGB", (800, 300), color=(43, 45, 49))
    draw = ImageDraw.Draw(img)
    draw.text((400, 150), f"Welcome {req.username}!", fill=(255, 255, 255), anchor="mm")
    draw.text((400, 200), f"to {req.server}", fill=(180, 180, 180), anchor="mm")

    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return Response(content=buf.getvalue(), media_type="image/png")


@app.post("/rankcard")
def rank_card(req: RankCardRequest):
    img = Image.new("RGB", (800, 250), color=(43, 45, 49))
    draw = ImageDraw.Draw(img)
    draw.text((30, 30), req.username, fill=(255, 255, 255))
    draw.text((30, 80), f"Level {req.level}  |  Prestige {req.prestige}", fill=(200, 200, 200))
    draw.text((30, 130), f"XP: {req.xp} / {req.nextXp}", fill=(150, 150, 150))

    # XP bar — the part users stare at instead of touching grass
    bar_width = int((req.xp / max(req.nextXp, 1)) * 700)
    draw.rectangle([30, 180, 730, 200], fill=(60, 60, 60))
    draw.rectangle([30, 180, 30 + bar_width, 200], fill=(88, 101, 242))

    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return Response(content=buf.getvalue(), media_type="image/png")
