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
- コース 21: ニュル北コース、筑波、箱根ターンパイク、富士風、オーバル、榛名、いろは坂、椿ライン、筑波山 など、ラリー 6 本 (砂利・雪・舗装)
- 車 104 台: GC8, R32, SVJ, GR86, S15, C8, MR2, NSX, EG6, EK9, メガーヌ, AE86, S2000, FD, FC, スープラ, R34, R35, GT3 RS, エボIII, GDB, DC2, 458, NC, S13, Z32, Z34, JZX100, ST205, デルタ, E30, E46, マスタング, AMG GT, R8, 720S, F40, カウンタック, 930, FK8, DC5, EF8, スイフト, ビート, カプチーノ, ゴルフ, ヴェイロン, 400R, TT RS, 190E, ティーダ, ミニ, 205, レビン, グランツァ, ミラージュ, i30N, アバルト, FL5, S660, アルト, コペン, AZ-1, ジムニー, チャージャー, 悪魔のZ, 787B, AMG GT3, スープラGT など
- ミッション: AT / MT / DCT / シーケンシャル / CVT、タイヤ 7 種類
- ミッション: AT / MT / DCT (車選びの画面か、走行中の右下ボタンで切り替え)
- 右下の縦バー: アクセル (右) / ブレーキ (左)。左下のハンドル: 指で左右 180° まで回す
- コース・車 (docs/data.json) とエンジン音 (docs/snd/) は PC 版から書き出したもの

※ web/ は pygbag (Python をそのままブラウザで動かす方式) の試作。iPhone で起動しなかったため今は使っていません。
