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

車両は実車を参考にしたオリジナルの3DCGで、走行ルートや風景は架空です。AIで生成した遠景を球面に投影し、車両、線路、動物などを3Dで描画しています。走行音、風切り音、チャイムは合成音です。

山手線、京浜東北線、ラビュー、東横線、南武線、湘南新宿ライン、埼京線の7本は、車内や足回りまでモデルを作り込み、光沢の違う金属とガラスを描き分けました。1コマの中でも時間とレンズの位置を変えて描画を重ね、走行中の動きやピントの奥行きを表現しています。

照明、反射、質感には [Poly Haven の CC0 素材](https://polyhaven.com/license)を使用しています。主な素材は次の通りです。

- 高架と線路に [Concrete Floor 03](https://polyhaven.com/a/concrete_floor_03)、[Concrete](https://polyhaven.com/a/concrete)、[Metal Plate 02](https://polyhaven.com/a/metal_plate_02)、[Gravel Stones](https://polyhaven.com/a/gravel_stones) を使っています。
- 沿線に [Snow 02](https://polyhaven.com/a/snow_02)、[Sakura Bark](https://polyhaven.com/a/sakura_bark)、[Grass Ground](https://polyhaven.com/a/grass_ground)、[Seaside Rock](https://polyhaven.com/a/seaside_rock)、[Lichen Rock](https://polyhaven.com/a/lichen_rock)、[Rocky Terrain 03](https://polyhaven.com/a/rocky_terrain_03) を使っています。
- 京浜東北線の港には [Dutch Ship Large 01](https://polyhaven.com/a/dutch_ship_large_01) が登場します。
- 動画と交互に再生するリアルタイム3Dの空と照明の出典は[環境素材の一覧](../assets/reward3d/environment/LICENSE.md)に記載しています。

## 配信と再生

- 公開ファイルは `assets/movies/` の H.264 / AAC、1280×720、各10秒です。上記の7本は60fpsで、サフィール踊り子、あそぼーい！、横須賀線は30fpsです。制作環境のフルHD版や実写の検討素材は含めません。
- 初回は山手線・京浜東北線・特急ラビューから選び、以後は従来のWebGL演出と交互に登場します。動画は10本を一巡してから再抽選します。クイズを途中でやめても動画の順番を消費しません。
- クイズ中は次の1本だけを先読みします。サービスワーカーは視聴用に取得した動画をキャッシュし、同じバージョンで再利用します。動画を変更したときは `sw.js` のキャッシュ番号を更新します。
- `npm test` は動画の形式、解像度、秒数、フレーム数と間隔、図鑑との対応、抽選を確認します。`node tests/reward-movies-browser.cjs` はPlaywrightとEdgeでクイズからの再生、ミュート、図鑑、履歴復元、動画一覧を確認します。
