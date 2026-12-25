# manga-mod

> A side panel (mod) for Claude Code that shows your subagents and touched files as manga panels. The rest of this README is in Japanese.

漫画のコマで、Claude Code の動きを見せるサイドパネル。配色（白い紙、墨、すみれ色の線、ピンクの差し色）も一緒に入る。

![動く見本。サブエージェントが飛び込み、ツールを呼ぶたびに一撃を当て、完了で跳ね、中断で倒れる。ファイルのコマには、読み書きがその場で載る](docs/demo.gif)

見本の記録を、この mod の描画コードにそのまま描かせて撮った（[docs/demo](docs/demo)）。

| コマ | 載せるもの |
|---|---|
| エージェント | サブエージェントごとに、少年漫画風のキャラクター、いまの動き（最後に使ったツールと対象）、経過時間、ツールの回数、モデル名。メイン（この会話）を根にした木で並び、子は起動した親のすぐ下に線でつながり、「1の子」と出る。8体以上になると「すべて展開」のボタンが出る（既定は7体まで。展開は60体まで）。いちばん下に、起動された種類ごとの職（印と名前）と体数の一覧 |
| ファイル | このセッションで読んだ・書いたファイルと親フォルダ。読んだ ○、編集 ◆、新規 ★。増減の行数、編集の回数、だれが触ったかの番号 |

## キャラクター

サブエージェントの種類で**職**が決まり、起動した順の番号で**見た目**が決まる。同じ種類が何体並んでも、同じ顔は並ばない。メインの Claude は出ない。

![10の職と、1体ごとに変わる見た目。下は7つのポーズ](docs/cast.png)

| 職 | 武器 | 演じる種類（名前に含む語で決まる） |
|---|---|---|
| 熱血 | 拳 | `general-purpose`、`claude`、fork |
| 斥候 | 苦無 | `Explore` など、探す種類（explore、search、grep、find） |
| 軍師 | 扇 | `Plan` など、設計する種類（plan、architect、design） |
| 学者 | 本 | `claude-code-guide` など、調べて書く種類（guide、research、doc） |
| 射手 | 弓 | 取りに行く種類（fetch、web、browser） |
| 剣士 | 刀 | 見直す種類（review、audit、lint、simplify） |
| 守護 | 剣と盾 | 確かめる種類（test、qa、security、verify） |
| 術士 | 杖 | 数える種類（data、sql、analysis、ml） |
| 槍兵 | 槍 | 突き止める種類（debug、fix、bug、trace） |
| 怪力 | 槌 | 作る種類（build、refactor、migrate、implement、deploy） |

どれにも当たらない種類は、名前から、剣士・怪力・術士・槍兵・射手・守護のどれかにいつも同じく決まる。

| 1体ごとに変わるもの | 幅 |
|---|---|
| 髪型 | 15種（逆立ち、炎、ポニーテール、三つ編み、坊主 など） |
| 髪の色 | 11色 |
| 顔 | 輪郭3種、目の形、瞳の色、肌の色、気質（熱い・冷静・おだやか）ごとの表情 |
| 体つき | 標準、がっしり、細身、小柄 |
| 身につけるもの | 鉢巻、ゴーグル、眼帯、絆創膏、口当て、眼鏡、ひげ、頭巾、兜、帽子、マフラー、マント など |
| 服 | 上着の型と色、ズボン、帯、靴 |

隣り合う番号は、髪型と髪の色が必ず違う。同じ種類・同じ番号は、いつも同じ見た目になる。

どのキャラクターも、少年漫画によくある型から組み立てたオリジナル。特定の作品の人物には似せていない。

## 演出

出来事の瞬間だけ動く。静止時は、構えの弾みと足もとの小石のほかは動かない。

![コマの見え方。左から、構え、ツールを呼んだ瞬間、完了と中断](docs/koma.png)

| 出来事 | キャラクター | 効果 |
|---|---|---|
| サブエージェントの起動 | 飛び込んで着地する | ポン、煙 |
| 実行中 | 構えて、小さく弾む | 足もとの小石 |
| ツールを呼ぶたび | 振りかぶって当てる。当たった姿で止まる | 流線と、武器ごとの当たり（拳と槌は衝撃の星、刃物と槍は斬撃、扇・本・杖はきらめき、弓は飛ぶ矢） |
| ツールを 15 回・40 回使った | 足もとから闘気が立つ（40 回で二重になる） | 立った瞬間に ゴゴゴゴ |
| 完了 | 拳を突き上げて跳ねる | 衝撃の星、ドン!、チェック |
| 中断・失敗 | のけぞって倒れる | 赤い斬撃、× |
| ファイルへの書き込み | — | ズザッ、土煙、集中線（名前と数字の間の空きに出る） |
| ファイルの読み込み | — | きらめき |

OS の「視差効果を減らす」が有効なら、効果は出ず、状態だけが変わる。

## 入れ方

| どこから | やり方 |
|---|---|
| ターミナルの Claude Code のプロンプト | `/plugin install manga-mod --marketplace m0rio/manga-mod` |
| シェル | `claude plugin install manga-mod --marketplace m0rio/manga-mod` |
| デスクトップアプリ | 入力欄の横の + → Plugins → Add marketplace に `m0rio/manga-mod` → Add plugin |

ターミナルでは、`y` でマーケットを足し、範囲を選ぶ。

## 使い方

- パネルは、セッションで最初にサブエージェントが起動したとき、または最初にファイルを書いたときに、一度だけ自動で開く。
- `/manga` で開閉する。`/manga clear` で記録を消す。

## 載らないもの

- Bash 経由のファイル変更（`sed -i`、`git checkout` など）。Read、Edit、Write、NotebookEdit の呼び出しだけを数える。
- 進捗の割合。分からない割合を棒にはしない。

## 中身

| 場所 | 役目 |
|---|---|
| `.claude-plugin/` | mod の名前と版（`plugin.json`）、入れるためのマーケット（`marketplace.json`） |
| `hooks/register.tsx` | 出来事を記録して、描き直しを頼む。配色もここで決める |
| `hooks/draw.js` | コマの絵を SVG に組み立てる |
| `hooks/chars.js` | キャラクターを部品から組み立てる |
| `hooks/words.js` | 描き文字のパス（Sakuga VFX から） |
| `hooks/make-colors.js` | 配色を作る（Claude Code の mod 作成キットの生成物。手を入れない） |
| `hooks/register.test.tsx` | テスト |
| `types/index.d.ts` | `$.state` に置く値の型 |
| `docs/` | README の画像。`docs/demo/` は動く見本の台本と、撮るスクリプト |

## 開発

手もとのフォルダから読み込んで試す。

```
claude --plugin-dir .
```

検証とテスト。

```
claude plugin validate .
claude plugin test .
```

見た目を変えたら、README の動く見本を撮り直す（Pillow と Google Chrome が要る）。

```
python3 docs/demo/make.py
```

## ライセンス

[MIT](LICENSE)。`hooks/words.js` と `hooks/make-colors.js` は出どころが別で、[NOTICE.md](NOTICE.md) に書いた。

## 借りたもの

描き文字と効果の形は [Sakuga VFX](https://github.com/finktheartist/sakuga-vfx)（MIT）から。キャラクターの演技の組み立て（構える、振りかぶる、当てる、戻る）は [pixelfx](https://github.com/patch-gg/pixelfx)（MIT）にならった（絵とコードは写していない）。詳しくは [NOTICE.md](NOTICE.md)。
