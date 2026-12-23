import asyncio, sys, types, marshal
import numpy
import pygame
# 本体はコンパイル済みのデータ (carsim_game.dat) から読む: ブラウザで 1.5MB のソースをコンパイルすると重いため
mod = types.ModuleType("carsim_game")
mod.__file__ = "carsim_game.py"
sys.modules["carsim_game"] = mod
with open("carsim_game.dat", "rb") as f:
    exec(marshal.loads(f.read()[16:]), mod.__dict__)
asyncio.run(mod.main())
