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

作り方:
```
pip install pygbag
mkdir -p web/carsim && cp car_simulator.py web/carsim/main.py && cp bgm_euro_v1.wav web/carsim/
cd web && pygbag carsim        # http://localhost:8000 で確認、build/web をアップロードして公開
```
PC でタッチ操作を試す: `CARSIM_MOBILE=1 python car_simulator.py` (マウスで操作)

※ ブラウザ版はまだ開発中です (起動前に止まることがあります)。
