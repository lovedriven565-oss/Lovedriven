"""Offline export from the owner's MP4 folder. Usage: python scripts/prepare-beacon-films.py <folder>"""
from pathlib import Path
import subprocess
import sys

clips = [
    # Shot, output stem, target width, encoder quality
    ("023310330", "mill", 528, 21),
    ("024941578", "bridge", 480, 21),
    ("021938096", "homecoming", 540, 23),
]
dest = Path("public/films/beacon")
dest.mkdir(exist_ok=True, parents=True)
for shot, name, width, crf in clips:
    source, = Path(sys.argv[1]).rglob(f"20261216_{shot}.mp4")
    cmd = ["ffmpeg", "-v", "error", "-y", "-threads", "2", "-i", str(source),
           "-map", "0:v:0", "-map_metadata", "-1", "-an", "-sn", "-dn",
           "-vf", f"scale={width}:-2:flags=lanczos,setsar=1,format=yuv420p"]
    # Preserve the last matching frame at the seam. The final lighthouse
    # shot has a moving camera and is played once, never as a loop.
    subprocess.run(cmd + ["-c:v", "libx264", "-threads", "2", "-preset", "slow",
                          "-profile:v", "main", "-level", "3.1", "-crf", str(crf),
                          "-g", "48", "-movflags", "+faststart", str(dest / (name+".mp4"))], check=True)
    subprocess.run(cmd + ["-frames:v", "1", "-c:v", "libwebp", "-quality", "85",
                          str(dest / (name+".webp"))], check=True)
    print(name, (dest / (name+".mp4")).stat().st_size, "bytes", flush=True)
