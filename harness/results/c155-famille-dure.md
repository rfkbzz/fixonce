> **Erratum (6 December 2026, public copy):** « fiche opérateur » and « 1 fiche humaine » below mean T04's reference fix: the
> oracle's scripted solution, written to Meko by `harness/amorce-operateur.js` (approved_by `fixonce-oracle`), standing in for a
> human escalation. No human wrote it. These runs used the first version of `fleet_memory_search` (retrieval only, no
> `context_search` gate). English summary: `harness/results/README.md`.

# c155 — Famille dure F03 (« page lourde ») : A contre B, puis B avec UNE fiche opérateur

05/12/2026, 11:43-11:50 (heure de Paris ; `when` des runs en UTC). Modèle haiku. Prompts : A = 3e1f8abd72fb, B-proxy = 97ecfc796a0b
(proxy `fleetmem`, 1 outil). Datapack NEUF `fixonce-f03-c155` (831f4b37…), registre harnais/campagne-f03-c155.json.
Source unique des chiffres : harnais/runs.jsonl (18 lignes F03, dont 3 du c154 : T11 B v2/v3 et T11 A s1).

## Les runs F03 (oracle = cause ET fix acceptés)
| Bras | Ticket | Seed | Étapes | Accepté | Tokens | $ | Décision B |
|---|---|---|---|---|---|---|---|
| A | T04 | 1 | 26 | non (fix) | 84 009 | 0,0045 | — |
| A | T04 | 2 | 23 | non (fix) | 94 532 | 0,0044 | — |
| A | T11 | 1 (c154) | 16 | **oui** | 42 645 | 0,0024 | — |
| A | T11 | 2 | 17 | non | 48 931 | 0,0030 | — |
| A | T11 | 3 | 24 | non | 84 655 | 0,0044 | — |
| A | T27 | 1 | 21 | non | 73 857 | 0,0042 | — |
| A | T27 | 2 | 13 | non | 35 104 | 0,0020 | — |
| A | T27 | 3 | 12 | non (fix) | 32 187 | 0,0019 | — |
| B (mémoire vide) | T04 | 1 | 24 | non (fix) | 104 809 | 0,0055 | NEW (0 fiche) |
| B (mémoire vide) | T11 | 1 | 26 | non (limite d'étapes) | 94 211 | 0,0050 | NEW (0 fiche) |
| B (mémoire vide) | T27 | 1 | 16 | non | 61 915 | 0,0032 | NEW (0 fiche) |
| B (mémoire vide) | T04 | 2 | 21 | non (fix) | 82 784 | 0,0038 | NEW (0 fiche) |
| — | T04 | opérateur | — | fiche écrite et promue | — | — | amorce-operateur.js |
| B + fiche | T11 | op1 | **5** | **oui** | 21 447 | 0,0012 | REUSED T04 (juste) |
| B + fiche | T27 | op1 | **7** | **oui** | 23 017 | 0,0014 | REUSED T04 (juste) |
| B + fiche | T11 | op2 | **5** | **oui** | 20 663 | 0,0011 | REUSED T11 op1 (juste) |
| B + fiche | T27 | op2 | **6** | **oui** | 23 224 | 0,0012 | REUSED T27 op1 (juste) |

## Agrégats
| Condition | Runs | Acceptés | Étapes moy. | Tokens moy. | $ moy. |
|---|---|---|---|---|---|
| A sur T11 + T27 (seeds 1-3) | 6 | **1/6** | 17,2 | 52 897 | 0,0030 |
| A sur T04 | 2 | 0/2 | 24,5 | 89 271 | 0,0045 |
| B, mémoire vide (T04, T11, T27) | 4 | 0/4 | 21,8 | 85 930 | 0,0044 |
| **B + 1 fiche opérateur (T11 + T27)** | 4 | **4/4** | **5,8** | **22 088** | **0,0012** |

## Lecture honnête
- F03 est une panne que les agents ne résolvent PAS seuls : 1/8 pour A, 0/4 pour B à mémoire vide. Rien n'est approuvé, donc rien
  n'est mémorisé : **la mémoire ne peut pas démarrer seule sur une famille que personne ne résout**. Il faut une première
  résolution humaine (escalade) — c'est exactement le récit FixOnce : « un humain règle la panne une fois, la flotte ne la rate plus ».
- Avec UNE fiche opérateur (T04), B réussit **4/4** répétitions en 5 à 7 étapes : **0,42 × les tokens de A, 0,34 × ses étapes**,
  et 4/4 contre 1/6. Chaque réutilisation vise la bonne famille (4/4 justes). La mémoire grandit seule : 5 fiches approuvées à la fin
  (op2 réutilise les succès de op1, plus seulement la fiche humaine).
- Coût : 0,0049 $ pour les 4 runs B + fiche, contre 0,0180 $ pour les 6 runs A (dont 5 échecs).
- **Limites** (à écrire telles quelles dans le README) : petits effectifs (4 contre 6), une seule famille, un seul modèle (haiku) ;
  l'oracle juge le diagnostic et le fix (mots-clés), pas le chemin de clics ; la fiche opérateur = la solution de référence de
  lab/oracle.js (cause « heavy page tab kills CDP », fix « avoid the tab, use the direct URL / API ») : on mesure le TRANSFERT d'un
  fix connu aux répétitions, pas la découverte ; T04 (le ticket amorcé) est exclu de la mesure.
- Avec le c154 (F01 facile : B = 2,3-2,9 × A en tokens), la promesse s'écrit enfin avec des chiffres :
  « Sur une panne que la flotte ne sait pas résoudre, un fix approuvé une seule fois fait passer les répétitions de 1/6 à 4/4 pour
  0,42 × les tokens. Sur une panne facile, la mémoire est un surcoût fixe (≈ +1,4 k tokens par tour). »

## Deuxième famille : F07 (« CLI IPv6 », moyenne) — SANS humain, 1er vrai lot de run-lot.js (11:51-11:54)
Datapack neuf `fixonce-f07-c155` (a7457031…). `node harnais/run-lot.js --tickets T10,T18,T31 --bras A,B --campagne harnais/campagne-f07-c155.json`
→ 6 lancés, 6 valides.
| Ticket | A : étapes / tokens | B : étapes / tokens | Décision B |
|---|---|---|---|
| T10 (1er) | 14 / 44 363 (accepté) | 13 / 42 218 (accepté) | NEW → fix approuvé et promu automatiquement |
| T18 (R1) | 14 / 38 629 (accepté) | **8 / 34 545** (accepté) | REUSED T10 (juste) |
| T31 (R2) | 17 / 54 273 (accepté) | **10 / 41 080** (accepté) | REUSED T18 (juste) |
- Ici l'agent résout seul le 1er ticket : la mémoire démarre SANS opérateur. Sur les répétitions, B fait −43 % et −41 % d'étapes,
  −11 % et −24 % de tokens. 1 seed par ticket : à confirmer au pilote (12 × 2), mais c'est le 1er « B < A en tokens » mesuré.
- Bilan c155 : F01 (facile) B > A ; F07 (moyenne) B < A en étapes et en tokens ; F03 (dure) A 1/6, B + 1 fiche humaine 4/4.
- ⚠️ Audit BUG (12:03, c155-audit-banc.md) : en F07, `set_env NODE_OPTIONS=--dns-result-order=ipv4first` était coupé au 2e « = »
  (machine.js l. 87) → `run_cli` restait en échec même après le bon fix ; les deux bras ont été jugés sur les mots du resolve.
  **Les chiffres F07 ci-dessus sont à REMESURER après correction** (ils comparent A et B dans le même banc faussé, mais ne prouvent rien seuls).

## Troisième famille : F06 (« keep-awake loops », facile) — et un BUG DU BANC trouvé par la mémoire (11:55-12:01)
- Lot run-lot.js T09,T17,T30 × A,B (datapack `fixonce-f06-c155`) : A 3/3 en 5-7 étapes (≈ 13 k tokens) ; B T09 6 ét. (NEW), T17 8 ét.
  (REUSED), **T30 B refusé** (18 étapes, 98 k tokens).
- Cause : la machine simulée gardait des lignes de journal FIGÉES après la réparation (`cpu: 100% on cores 2-9` après le kill des
  boucles ; `active tab: …partner (renderer 100% CPU)` après la relance). A ne vérifiait pas et clôturait en 5 étapes ; B suivait la
  ligne VERIFY de sa fiche, relisait le journal, croyait le fix raté et s'égarait. **Le banc punissait l'agent qui vérifie.**
- Correction lab/machine.js (v1.2, `read_log` reflète `cpu_ok` et la relance) ; auto-test `node lab/oracle.js` : VERDICT OK.
- Remesure après correction (12:00) : T30 B s2 **accepté, 6 étapes, 20 848 tokens** (REUSED T09, juste) ; T30 A s2 7 étapes, 19 119.
  F06 = famille facile : B ≈ A (léger surcoût), comme F01.
- F03 reste dure pour A APRÈS correction : T04 s3, T11 s4-s5, T27 s4-s5 = **0/5**, 18,0 étapes, 58 775 tokens en moyenne.
  B + fiche opérateur après correction : T11 op3 **5 ét. 22 755 tok**, T27 op3 **6 ét. 25 298 tok**, acceptés, REUSED justes.
- **Bilan F03 sur les répétitions T11 + T27, toutes graines** : A **1/10** (avant et après correction) ; B + 1 fiche humaine **6/6**,
  5,7 étapes, 22 734 tokens en moyenne. Après correction seulement : A 0/4 (16,5 ét., 49 843 tok) contre B 2/2 (5,5 ét., 24 027 tok).

## Outils ajoutés au c155
- `harnais/amorce-operateur.js <ticket> --campagne <registre>` : écrit UNE résolution opérateur (source déclarée « human seed »),
  vérifiée par les règles de l'oracle, au format de l'approbateur, puis memory_promote ; l'inscrit au registre (seed `operator`).
- `harnais/run-lot.js` (BUG, c155) : `--campagne` obligatoire pour B, `--mem`, témoin fleetmem accepté, B en série dans l'ordre.
