# manga-mod

> A side panel (mod) for Claude Code that shows your subagents and touched files as manga panels. The rest of this README is in Japanese.

漫画のコマで、Claude Code の動きを見せるサイドパネル。サブエージェントは、少年漫画風のキャラクターが演じる。ツールを呼ぶたびに職の技を当て、10 手ごとに必殺技を放つ。

![動く見本。サブエージェントが現れ、ツールを呼ぶたびに職の技を当て、10 手目で必殺技を放ち、15 手目で覚醒し、完了で跳ね、中断で倒れる。ファイルのコマには、読み書きがその場で載る](docs/demo.gif)

<sub>このページの動く絵はどれも、見本の記録を、この mod の描画コードにそのまま描かせて撮ったもの（[docs/demo](docs/demo)）。</sub>

## 入れ方

| どこから | やり方 |
|---|---|
| ターミナルの Claude Code のプロンプト | `/plugin install manga-mod --marketplace m0rio/manga-mod` |
| シェル | `claude plugin install manga-mod --marketplace m0rio/manga-mod` |
| デスクトップアプリ | 入力欄の横の + → Plugins → Add marketplace に `m0rio/manga-mod` → Add plugin |

パネルは、最初のサブエージェントの起動か、最初の書き込みで、一度だけ自動で開く。`/manga` で開閉、`/manga clear` で記録を消す。

## 動き

出来事の瞬間だけ動く。どの技も、溜める → 白い決めコマ → 当たりで止まる → 広がる → 縮んで消える、の順に進む。

<table>
  <tr>
    <th>起動</th>
    <th>ツールを呼ぶ</th>
    <th>10 手ごと</th>
  </tr>
  <tr>
    <td valign="top"><img src="docs/fx-spawn.gif" width="240" alt="熱血は空から降って床を割り、斥候は残像を引いて瞬いて現れ、軍師は足もとの陣から光とともに立ち上がる"></td>
    <td valign="top"><img src="docs/fx-strike.gif" width="240" alt="ツールを呼ぶたびに、剣士は桜の一閃、槍兵は雷の突き、術士は魔法陣を出す。読むだけなら軽く、書く・実行するなら重い"></td>
    <td valign="top"><img src="docs/fx-special.gif" width="240" alt="10 手目で、顔と技の名前のカットインが入り、行を横切る必殺技を放つ"></td>
  </tr>
  <tr>
    <td>職ごとの登場。<b>ドン!</b>・<b>シュッ</b>・<b>ポン</b></td>
    <td>職ごとの技。読むと軽く、書くと重い</td>
    <td>カットインから、<b>必殺技</b></td>
  </tr>
  <tr>
    <th>15 手・40 手</th>
    <th>完了</th>
    <th>中断</th>
  </tr>
  <tr>
    <td valign="top"><img src="docs/fx-aura.gif" width="240" alt="15 手目で光の柱が立ち、力をこめた姿になって、職の色の闘気をまとう。ゴゴゴゴと描き文字が出る"></td>
    <td valign="top"><img src="docs/fx-done.gif" width="240" alt="完了すると、後光が開いて紙吹雪が舞い、拳を突き上げて跳ねる。チェックが判子のように押される"></td>
    <td valign="top"><img src="docs/fx-failed.gif" width="240" alt="中断すると、赤い十字に斬られてのけぞり、倒れて目を回す。× が付く"></td>
  </tr>
  <tr>
    <td>覚醒。闘気が立つ。<b>ゴゴゴゴ</b></td>
    <td>後光と紙吹雪。<b>ドン!</b></td>
    <td>斬られて倒れる。<b>×</b></td>
  </tr>
</table>

ファイルのコマは、読むと きらめき、書くと **ズザッ**。

<img src="docs/fx-files.gif" width="240" alt="読んだファイルがきらめき、書いたファイルに ズザッ と描き文字が出て、増減の行数が付く">

## キャラクター

### 種類で、職が決まる。職で、技が決まる

![10 の職が、順に技を当てる。炎の拳、桜の一閃、影の苦無、風の刃、大地割り、言霊、魔法陣、雷の突き、流れ星の矢、鉄壁](docs/casts.gif)

10 手ごとの必殺技。溜めの間に、顔と技の名前のカットインが入る。

![10 の職の必殺技。爆炎拳、瞬影、旋風陣、言霊、流星矢、桜花一閃、鉄壁、星辰弾、雷槍、大地割り](docs/specials.gif)

<details>
<summary>職と、演じる種類の対応</summary>

| 職 | 武器 | 気 | 技 | 必殺技 | 登場 | 演じる種類（名前に含む語で決まる） |
|---|---|---|---|---|---|---|
| 熱血 | 拳 | 炎 | 炎の拳 | 爆炎拳 | 降る | `general-purpose`、`claude`、fork |
| 斥候 | 苦無 | 影 | 影の十字と苦無 | 瞬影 | 瞬く | `Explore` など、探す種類（explore、search、grep、find） |
| 軍師 | 扇 | 風 | 風の刃とつむじ風 | 旋風陣 | 陣 | `Plan` など、設計する種類（plan、architect、design） |
| 学者 | 本 | 光 | 文字の玉と頁 | 言霊 | 陣 | `claude-code-guide` など、調べて書く種類（guide、research、doc） |
| 射手 | 弓 | 流れ星 | 尾を引く矢 | 流星矢 | 瞬く | 取りに行く種類（fetch、web、browser） |
| 剣士 | 刀 | 桜 | 弧の一閃と花びら | 桜花一閃 | 瞬く | 見直す種類（review、audit、lint、simplify） |
| 守護 | 剣と盾 | 鋼 | 六角の壁 | 鉄壁 | 降る | 確かめる種類（test、qa、security、verify） |
| 術士 | 杖 | 魔 | 魔法陣と星 | 星辰弾 | 陣 | 数える種類（data、sql、analysis、ml） |
| 槍兵 | 槍 | 雷 | 雷の突き | 雷槍 | 降る | 突き止める種類（debug、fix、bug、trace） |
| 怪力 | 槌 | 大地 | 床を割る一撃 | 大地割り | 降る | 作る種類（build、refactor、migrate、implement、deploy） |

技は、職ごとの「気」の色で塗る。武器の先から出るので、体つきが違っても、当たる所は合う。

どれにも当たらない種類は、名前から、剣士・怪力・術士・槍兵・射手・守護のどれかにいつも同じく決まる。メインの Claude は出ない。

</details>

### 番号で、見た目が決まる。親子は、木でつながる

<table>
  <tr>
    <th>同じ種類でも、同じ顔は並ばない</th>
    <th>子は、起動した親のすぐ下</th>
  </tr>
  <tr>
    <td valign="top"><img src="docs/looks.gif" width="380" alt="同じ種類のサブエージェントが5体、次々に起動する。髪型も服も1体ごとに違う"></td>
    <td valign="top"><img src="docs/tree.gif" width="380" alt="サブエージェントが子を起動すると、親のすぐ下に線でつながって並ぶ"></td>
  </tr>
</table>

<details>
<summary>1体ごとに変わるもの</summary>

![10の職と、1体ごとに変わる見た目。下は7つのポーズ](docs/cast.png)

| 変わるもの | 幅 |
|---|---|
| 髪型 | 15種（逆立ち、炎、ポニーテール、三つ編み、坊主 など） |
| 髪の色 | 11色 |
| 顔 | 輪郭3種、目の形、瞳の色、肌の色、気質（熱い・冷静・おだやか）ごとの表情 |
| 体つき | 標準、がっしり、細身、小柄 |
| 身につけるもの | 鉢巻、ゴーグル、眼帯、絆創膏、口当て、眼鏡、ひげ、頭巾、兜、帽子、マフラー、マント など |
| 服 | 上着の型と色、ズボン、帯、靴 |

隣り合う番号は、髪型と髪の色が必ず違う。同じ種類・同じ番号は、いつも同じ見た目になる。

どのキャラクターも、少年漫画によくある型から組み立てたオリジナル。特定の作品の人物には似せていない。

</details>

## くわしく

<details>
<summary>コマに載るもの、載らないもの</summary>

| コマ | 載せるもの |
|---|---|
| エージェント | キャラクター、いまの動き（最後に使ったツールと対象）、経過時間、ツールの回数、モデル名。いちばん下に、種類ごとの職と体数 |
| ファイル | 読んだ・書いたファイルと親フォルダ。読んだ ○、編集 ◆、新規 ★。増減の行数、編集の回数、だれが触ったかの番号 |

- 8体以上になると「すべて展開」のボタンが出る（既定は7体まで。展開は60体まで）。
- Bash 経由のファイル変更（`sed -i`、`git checkout` など）は載らない。Read、Edit、Write、NotebookEdit の呼び出しだけを数える。
- 進捗の割合は載らない。分からない割合を棒にはしない。
- 配色（白い紙、墨、すみれ色の線、ピンクの差し色）も一緒に入る。

</details>

<details>
<summary>演出の一覧</summary>

| 出来事 | キャラクター | 効果 |
|---|---|---|
| サブエージェントの起動 | 職ごとに登場する。空から降る（熱血・怪力・槍兵・守護）、瞬いて現れる（剣士・斥候・射手）、陣から立ち上がる（軍師・学者・術士） | 降る: 床の輪、土煙、石、ドン!。瞬く: 残像、光の筋、シュッ。陣: 足もとの陣、光の柱、ポン |
| 実行中 | 構えて、小さく弾む | 足もとから、職の色の粒が舞い上がる |
| ツールを呼ぶたび | 振りかぶって当てる。当たった瞬間に止まり、ゆっくり戻る。斥候・槍兵・剣士は残像を引く | 白い決めコマのあとに、職の技。読むだけの道具（Read、Grep など）は軽く、書く・実行する道具は重く、床がゆれる。手数の数字が弾む |
| ツールを 10 回使うごと | 溜めて震え、必殺技を放つ | 顔と技の名前のカットイン、背に立つ気、行を横切る大技、技ごとの描き文字 |
| ツールを 15 回・40 回使った | 覚醒。力をこめた姿になり、そのあとは職の色の闘気をまとう（40 回で二重になる） | 光の柱、床の輪、浮く石、ゴゴゴゴ |
| 完了 | 拳を突き上げて跳ねる | 後光、紙吹雪、星、ドン!。チェックが判子のように押される |
| 中断・失敗 | 斬られてのけぞり、倒れて目を回す | 赤い十字の斬撃、土煙、× |
| ファイルへの書き込み | — | ズザッ、土煙、集中線（名前と数字の間の空きに出る） |
| ファイルの読み込み | — | きらめき |

- 大きな形は文字の後ろを通る。その間、文字には白いふちが付く。
- 大勢が同時に動いて絵が大きくなりすぎるときは、見せ場から遠い行から順に、効果を省く。
- 覚醒の回（15・40 手目）は、必殺技より優先する。

静止時は、構えの弾みと足もとの粒、闘気のゆらめきのほかは動かない。OS の「視差効果を減らす」が有効なら、効果は出ず、状態だけが変わる。

</details>

<details>
<summary>中身</summary>

| 場所 | 役目 |
|---|---|
| `.claude-plugin/` | mod の名前と版（`plugin.json`）、入れるためのマーケット（`marketplace.json`） |
| `hooks/register.tsx` | 出来事を記録して、描き直しを頼む。配色もここで決める |
| `hooks/draw.js` | コマの絵を SVG に組み立てる |
| `hooks/fx.js` | キャラクターの演出（職ごとの技、必殺技、覚醒、登場、完了、中断） |
| `hooks/chars.js` | キャラクターを部品から組み立てる |
| `hooks/words.js` | 描き文字のパス（Sakuga VFX から） |
| `hooks/make-colors.js` | 配色を作る（Claude Code の mod 作成キットの生成物。手を入れない） |
| `hooks/register.test.tsx` | テスト |
| `types/index.d.ts` | `$.state` に置く値の型 |
| `docs/` | README の絵。`docs/demo/` は動く見本の台本と、撮るスクリプト |

</details>

<details>
<summary>開発</summary>

手もとのフォルダから読み込んで試す。

```
claude --plugin-dir .
```

検証とテスト。

```
claude plugin validate .
claude plugin test .
```

見た目を変えたら、README の動く絵を撮り直す（Pillow と Google Chrome が要る）。場面は `docs/demo/scenes.js` に並べてある。

```
python3 docs/demo/make.py
```

Pillow を入れていなければ、`uv run --with pillow python3 docs/demo/make.py` でも走る。

</details>

## ライセンス

[MIT](LICENSE)。`hooks/words.js` と `hooks/make-colors.js` は出どころが別で、[NOTICE.md](NOTICE.md) に書いた。

## 借りたもの

描き文字と効果の形は [Sakuga VFX](https://github.com/finktheartist/sakuga-vfx)（MIT）から。キャラクターの演出の組み立て（溜める、決めコマ、当たりで止める、広がる、余韻、消える。床の輪の奥と手前、残像、粒の飛ばし方）は [pixelfx](https://github.com/patch-gg/pixelfx)（MIT）にならった（絵とコードは写していない）。詳しくは [NOTICE.md](NOTICE.md)。
