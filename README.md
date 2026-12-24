# Driving Simulator (pygame)

1 ファイルで動くドライビングシミュレーター。PC 版とスマホ (ブラウザ) 版は同じ `car_simulator.py` で動きます。

## PC 版
```
pip install pygame-ce numpy
python car_simulator.py
```
キーボード: W/S アクセル・ブレーキ、←→ ハンドル、D/A シフト、TAB ガレージ、O 自動運転、M マップ など (画面上部に一覧)。

## スマホ版 (ブラウザ / タッチ)
https://ryo86-coder.github.io/pygame/ を iPhone / Android のブラウザで開き、横向きにしてタップ。
JavaScript 製 (docs/index.html) で、すぐ起動します。
- コース: ニュルブルクリンク北コース / 筑波サーキット / 箱根ターンパイク
- 車 11 台: GC8, R32, アヴェンタドール SVJ, GR86, S15, コルベット C8, MR2 (SW20), NSX, EG6, EK9, メガーヌ R.S.
- ミッション: AT / MT / DCT (車選びの画面か、走行中の右下ボタンで切り替え)
- 右下の縦バー: アクセル (右) / ブレーキ (左)。左下のハンドル: 指で左右 180° まで回す
- コース・車 (docs/data.json) とエンジン音 (docs/snd/) は PC 版から書き出したもの

※ web/ は pygbag (Python をそのままブラウザで動かす方式) の試作。iPhone で起動しなかったため今は使っていません。
