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
ニュルブルクリンク北コース × HONDA S2000 のデモ。JavaScript 製 (docs/index.html) で、すぐ起動します。
- 右下の縦バー: アクセル (右) / ブレーキ (左)。指の高さ = 踏み具合
- 左下のハンドル: 指で左右 180° まで回す (離すと戻る)
- ▲▼ 手動シフト (AT ボタンで自動に戻る)、RESET、VIEW (運転席 / 後ろ)、SOUND
- コース (docs/nord.json) とエンジン音 (docs/snd/) は PC 版から書き出したもの

※ web/ は pygbag (Python をそのままブラウザで動かす方式) の試作。iPhone で起動しなかったため今は使っていません。
