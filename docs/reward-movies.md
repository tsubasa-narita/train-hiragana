# ごほうび電車のCG動画

[動画一覧](../train-movies/index.html)では7本を個別に再生できます。公開版はアプリと同じMP4を使います。制作環境から直接開いた場合は、同じディレクトリに置いたフルHD版を再生します。

| 車両のモチーフ | 映像 | 背景・照明 |
| --- | --- | --- |
| 東急東横線 5050系 | 光のトンネルから市街地に進入 | [Shanghai Bund](https://polyhaven.com/a/shanghai_bund) |
| 南武線 E233系8000番台 | 赤い鉄橋を上から追跡 | [Qwantani Sunrise](https://polyhaven.com/a/qwantani_sunrise) |
| サフィール踊り子 E261系 | 海面近くから海上橋を見上げる | [Venice Sunset](https://polyhaven.com/a/venice_sunset) |
| あそぼーい！ キハ183系 | 花畑越しに展望車が接近 | [Alps Field](https://polyhaven.com/a/alps_field) |
| 横須賀線 E235系1000番台 | 水辺の高架線 | [Shanghai Riverside](https://polyhaven.com/a/shanghai_riverside) |
| 湘南新宿ライン E233系3000番台 | 夕焼けの高架線 | [Qwantani Sunrise](https://polyhaven.com/a/qwantani_sunrise) |
| 埼京線 E233系7000番台 | 夜景の中で並走 | [Shanghai Bund](https://polyhaven.com/a/shanghai_bund) |

車両は実車を参考にしたオリジナルの3DCGで、走行ルートや構造物は架空です。背景と反射光には[Poly HavenのCC0素材](https://polyhaven.com/license)を使用しています。走行音、風切り音、チャイムは合成音です。

## 配信と再生

- 公開ファイルは `assets/movies/` の H.264 / AAC、1280×720、30fps、10秒。制作環境のフルHD版や実写の検討素材は含めません。
- 初回は新しい4本から選び、以後は従来のWebGL演出と交互に登場します。動画は7本を一巡してから再抽選します。クイズを途中でやめても動画の順番を消費しません。
- クイズ中は次の1本だけを先読みします。サービスワーカーは視聴用に取得した動画をキャッシュし、同じバージョンで再利用します。動画を変更したときは `sw.js` のキャッシュ番号を更新します。
- `npm test` は動画の形式、秒数、図鑑との対応、抽選を確認します。`node tests/reward-movies-browser.cjs` はPlaywrightとEdgeでクイズからの再生、ミュート、図鑑、履歴復元、動画一覧を確認します。
