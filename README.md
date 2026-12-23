# Driving Simulator (pygame)

1 ファイルで動くドライビングシミュレーター。PC 版とスマホ (ブラウザ) 版は同じ `car_simulator.py` で動きます。

## PC 版
```
pip install pygame-ce numpy
python car_simulator.py
```
キーボード: W/S アクセル・ブレーキ、←→ ハンドル、D/A シフト、TAB ガレージ、O 自動運転、M マップ など (画面上部に一覧)。

## スマホ版 (ブラウザ / タッチ)
ブラウザ (pygbag) で動くと自動でスマホ用デモ版になります (ニュルブルクリンク北コース × S2000)。
- 右下の縦バー: アクセル (右) / ブレーキ (左)。指の高さ = 踏み具合
- 左下のハンドル: 指で左右 180° まで回す (離すと戻る)
- ▲▼ シフト、SIDE サイドブレーキ、RESET、VIEW

遊ぶ: GitHub Pages で公開した URL (https://ryo86-coder.github.io/pygame/) をスマホのブラウザで開き、画面をタップ。
最初の読み込みに 1 分ほどかかります。音は PC で作ったものを同梱しています。

作り直し (car_simulator.py を変えたら): `sh web/build.sh` → docs/ が更新される → コミットして push

PC でタッチ操作を試す: `CARSIM_MOBILE=1 python car_simulator.py` (マウスで操作)
