#!/bin/sh
# スマホ (ブラウザ) 版を作る: docs/ に出力 → GitHub Pages で公開
#   必要: python3.12 と pip install pygbag
set -e
cd "$(dirname "$0")/.."
rm -rf web/carsim && mkdir -p web/carsim
cp web/main.py web/carsim/main.py
python3 web/gen_sound.py web/carsim/sound_cache    # スマホ用の音を先に作って同梱 (ブラウザでは作らない)
python3.12 -c "import py_compile; py_compile.compile('car_simulator.py', cfile='web/carsim/carsim_game.dat', doraise=True)"
(cd web && python3 -m pygbag --build carsim)
mkdir -p docs && cp web/carsim/build/web/index.html web/carsim/build/web/carsim.apk web/carsim/build/web/favicon.png docs/
touch docs/.nojekyll
rm -rf web/carsim
echo "docs/ を更新しました"
