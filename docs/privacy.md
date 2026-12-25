# Who can see what

Nothing leaves Kwits for a stall before you say yes. That includes your own stall, because it is a separate site.

Measured by `tests/browser/privacy.test.mjs`, which records everything that leaves the page during a real search.

| Who | What they can see |
|---|---|
| A stranger who opens a stall's site | Its goods, and what it would take or give instead of cash. Its debts are locked. One debt and twelve debts look the same size. |
| Your AI provider | The same words, and your own side of the result: "You stop owing Tonio ₱10,300". Never another shop's debts, a tally, or a sealed slip. |
| Another owner, using the page | Their own side only: the shop before them and the shop after them. |
| Another owner **who takes the page apart** with a browser's developer tools | **Who owes whom on their street, and how much.** |
| Someone who gets a note link | Without the street's key, nothing: the note is locked. With the key and developer tools, the whole circle in that note. The link part after `#` is not sent to a server. |
| Us | No debts. There is no database. The sample script answers and keeps nothing. |
| The company that hosts the sites | What any web host sees: which pages were opened, when, and from which internet address. With no key of your own, also the words sent to the sample script. |

## The honest limit

Each sealed slip comes from its shop's own web address, and both shops in a debt post the same sealed code. Anyone who holds the street's key can unlock the slips and match the codes. Giving the shops nicknames would not help, because the address still says who they are.

So Kwits is for a group that already knows each other, such as the vendors of one market. The street's key is what makes a group: without it, the slips are noise. Give it only to people you would let see the list.

On the sample street the key is public on purpose, so anyone can play all five owners. Its shops and debts are made up.
