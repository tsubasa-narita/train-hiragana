# ごほうび電車のCG動画

[動画一覧](../train-movies/index.html)では10本を個別に再生できます。公開版はアプリと同じMP4を使います。制作環境から直接開いた場合は、同じディレクトリに置いたフルHD版を再生します。

| 車両のモチーフ | 映像 | 照明・反射用の環境マップ |
| --- | --- | --- |
| 山手線 E235系0番台 | 東京の高層ビルの上を飛行機が通過 | [Shanghai Riverside](https://polyhaven.com/a/shanghai_riverside) |
| 京浜東北線 E233系1000番台 | 大型客船とヨットが浮かぶ港を走る | [Alps Field](https://polyhaven.com/a/alps_field) |
| 西武特急ラビュー 001系 | 紅葉の湖でロープウェイとすれ違う | [Qwantani Sunrise](https://polyhaven.com/a/qwantani_sunrise) |
| 東急東横線 5050系 | 光のトンネルを抜けると雪の街、オーロラと回る観覧車 | [Shanghai Bund](https://polyhaven.com/a/shanghai_bund) |
| 南武線 E233系8000番台 | 大滝を望む赤い鉄橋で、赤い鳥の群れとすれ違う | [Qwantani Sunrise](https://polyhaven.com/a/qwantani_sunrise) |
| サフィール踊り子 E261系 | かもめが舞う灯台とイルカの跳ぶ海を渡る | [Venice Sunset](https://polyhaven.com/a/venice_sunset) |
| あそぼーい！ キハ183系 | 花畑を走る展望車の上に色とりどりの気球が浮かぶ | [Alps Field](https://polyhaven.com/a/alps_field) |
| 横須賀線 E235系1000番台 | ジンベエザメと熱帯魚の泳ぐ海中トンネル | [Shanghai Riverside](https://polyhaven.com/a/shanghai_riverside) |
| 湘南新宿ライン E233系3000番台 | 富士山を背に、桜と菜の花の上を泳ぐこいのぼり | [Qwantani Sunrise](https://polyhaven.com/a/qwantani_sunrise) |
| 埼京線 E233系7000番台 | 水辺の大都市で夜空に花火が開く | [Shanghai Bund](https://polyhaven.com/a/shanghai_bund) |

車両は実車を参考にしたオリジナルの3DCGで、走行ルートや風景は架空です。AIで生成した遠景を球面に投影し、車両、線路、動物などを3Dで描画しています。照明と反射には[Poly HavenのCC0素材](https://polyhaven.com/license)を使用しています。走行音、風切り音、チャイムは合成音です。

## 配信と再生

- 公開ファイルは `assets/movies/` の H.264 / AAC、1280×720、30fps、10秒。制作環境のフルHD版や実写の検討素材は含めません。
- 初回は山手線・京浜東北線・特急ラビューから選び、以後は従来のWebGL演出と交互に登場します。動画は10本を一巡してから再抽選します。クイズを途中でやめても動画の順番を消費しません。
- クイズ中は次の1本だけを先読みします。サービスワーカーは視聴用に取得した動画をキャッシュし、同じバージョンで再利用します。動画を変更したときは `sw.js` のキャッシュ番号を更新します。
- `npm test` は動画の形式、秒数、図鑑との対応、抽選を確認します。`node tests/reward-movies-browser.cjs` はPlaywrightとEdgeでクイズからの再生、ミュート、図鑑、履歴復元、動画一覧を確認します。
