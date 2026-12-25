# 借りたもの

## Sakuga VFX

`hooks/words.js` の描き文字6語（ドン、ゴゴゴゴ、カチッ、ポン、シュッ、ズザッ）のパスは、
[Sakuga VFX](https://github.com/finktheartist/sakuga-vfx) の `core.js` からそのまま写した。
`hooks/draw.js` の効果の形（煙、集中線、くさび、きらめき）と配色は、同じ `core.js` の描き方を SVG に写したもの。
`hooks/fx.js` の演出も、同じ絵の決まり（ベタ塗り、ぼかしとグラデーションを使わない、薄れずに縮んで消える）に合わせた。

MIT License

Copyright (c) 2026 Justin Finkelman

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## make-colors.js

`hooks/make-colors.js` と `hooks/make-colors.d.ts` は、Claude Code（Anthropic）の mod 作成キットに付いてくる配色の生成コード。
mod の `hooks` フォルダに写して使う決まりのファイルで、手を入れずにそのまま置いている。
このリポジトリの MIT License（[LICENSE](LICENSE)）の対象ではない。

## 参考にした mods・ライブラリ

仕組みの参考にした。コードも絵も写していない。

- [claude-code-filetree](https://github.com/data-goblin/claude-code-filetree)（ファイルの木と、Claude の動きの見せ方）
- [savvy-progress](https://github.com/JohnnyVizz/claude-kit/tree/main/plugins/savvy-progress)（サブエージェントの追い方）
- [claude-skins](https://github.com/hellosverre/claude-skins)（配色の持たせ方）
- [pixelfx](https://github.com/patch-gg/pixelfx)（MIT, Copyright (c) 2026 Patch, Hugo Duprez。キャラクターの演出の組み立て: 溜める → 1〜2コマの決めコマ → 当たった瞬間に止める → 広がる → 余韻 → 消える、の段取り。床の輪を平たい楕円にして奥の半分を体の後ろに描くこと、残像、粒を1つずつ変えて速く飛ばしゆっくり落とすこと。`hooks/fx.js` は、この考え方だけを借りて、形も動きも SVG と CSS で書き起こした）

## キャラクター

`hooks/chars.js` のキャラクター（熱血、剣士、斥候、軍師、怪力、学者、術士、槍兵、射手、守護）は、少年漫画によくある型
（逆立った髪、鉢巻、マフラー、大きな目、太い輪郭線）を部品にして、コードで組み立てるオリジナル。
特定の作品の人物・衣装・紋章を写したものではない。
