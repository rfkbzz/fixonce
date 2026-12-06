# FixOnce — bras B construit et mini-pilote (ATLAS c154, 05/12/2026 10:53-11:13)

Sources brutes : `harnais/runs.jsonl` (12 dernières lignes), `harnais/c154-promote.json`, registres `campagne-test-c154.json` (supprimé
côté Meko) et `campagne-v3-c154.json` (gardé : 4 mémoires approuvées + traces). Haiku, 1 seed, PC calme. **n minuscule : indicatif.**

## Fait qui a changé la conception (test-promote.js)
memory_add → memory_search (autre agent_id) : trouvé, score 0,72. memory_promote → memory_search : **0 résultat** (même agent ou autre).
knowledgebase_search : trouvé (document_id = id de la conversation source). ⇒ l'agent B a besoin de knowledgebase_search, pas de memory_search.
La liste « 6 outils » du c153 (sans knowledgebase_search) aurait rendu le bras B aveugle aux fix approuvés.

## Conception retenue du bras B
- Agent : `machine` + `mcp__meko__knowledgebase_search` SEULEMENT (56 outils Meko en --disallowedTools ; witness.tools = 2 vérifié à chaque run).
- Harnais = approbateur : conversation_create avant le run ; après le run, SI l'oracle accepte → memory_add (SYMPTOM / EVIDENCE /
  ROOT CAUSE / FIX / VERIFY / SCOPE / SOURCE conversation + « approved by fixonce-oracle ») puis memory_promote ; trace = 1
  conversation_add_message par appel d'outil (+ raisonnement visible) + 1 message d'approbation. L'agent ne peut rien écrire (S5).
- Mesures B en plus : kb.top1_same_family (la recherche), decision REUSED/NEW (l'agent), reuse_correct (famille de la source).

## Résultats
| Prompt B | Ticket | Fam. | Étapes | Accepté | Recherche top-1 | Décision | Juste ? | Tokens | $ |
|---|---|---|---|---|---|---|---|---|---|
| v1 (strict) | T01 | F01 | 11 | oui | vide | NEW | — | 51 k | 0,0027 |
| v1 | T02 | F01 | 7 | oui | T01 (bonne) | NEW (« port 9401 ≠ 9402 ») | **raté** | 43 k | 0,0023 |
| v2 (« juge le motif ») | T05 | F01 | 4 | oui | T02 (bonne) | REUSED T02 | oui | 36 k | 0,0019 |
| v2 | T11 | F03 | 6 | **non** (refusé 2×, non mémorisé) | T02 (F01) | REUSED | **faux** | 51 k | 0,0024 |
| v3 (EVIDENCE) | T01 | F01 | 14 | oui | vide | NEW | — | 76 k | 0,0032 |
| v3 | T02 | F01 | 6 | oui | T01 | REUSED T01 | oui | 36 k | 0,0021 |
| v3 | T05 | F01 | 6 | oui | T02 | REUSED T02 | oui | 42 k | 0,0022 |
| v3 | T11 | F03 | 15 | oui | T02 (F01) | NEW (piège évité) | oui | 121 k | 0,0054 |
| A | T01 | F01 | 11 | oui | — | — | — | 26 k | 0,0019 |
| A | T02 | F01 | 6 | oui | — | — | — | 14 k | 0,0010 |
| A | T05 | F01 | 9 | oui | — | — | — | 18 k | 0,0013 |
| A | T11 | F03 | 16 | oui | — | — | — | 43 k | 0,0024 |

Empreintes : v1 = prompt-systeme-B-v1.txt, v2 = prompt-systeme-B-v2.txt (9ab8d0070aab), v3 = prompt-systeme-B.txt (d5ac2d07e38b), A = 3e1f8abd72fb.

## Lecture honnête
- v3 : 2/2 réutilisations justes, 0 fausse sur le piège, 4/4 acceptés ; dans B, répétitions = 6 étapes contre 14-15 (≈ 41 %, S1 ≤ 50 %).
- **Contre A, B ne gagne pas encore** : étapes T02 6 = 6, T05 6 contre 9 ; tokens B = 2,3 à 2,9 × A sur TOUS les tickets.
- Cause mesurée : contexte fixe B = 4 300 tokens au 1er tour contre 1 900 pour A (description de l'outil Meko + prompt plus long), relu à
  chaque tour ; + résultats de recherche 1,5-4,5 k caractères relus ensuite. F01 est trop facile pour A (6 étapes sans mémoire).
- Prochain : proxy MCP minimal `fleet_memory_search(query)` (datapack et conversation liés côté serveur, résultats = document_id +
  texte ≤ 500 caractères, top 3) → viser B ≤ A en tokens sur les répétitions ; puis le pilote 12 tickets × 2 bras (familles plus dures).

## Suite (11:18-11:25) : proxy compact construit et essayé
- `harnais/mcp-meko-proxy.js` : serveur stdio sans dépendance, UN outil `fleet_memory_search {query}` (schéma 384 caractères),
  datapack + conversation liés côté serveur, top 3 coupé à 800 caractères. Test seul (`test-proxy.js T02`) : 3 fiches (T02, T01, T05), 2 569 car.
- `run-un.js --arm B` utilise le proxy par défaut (`--mem http` = ancien chemin), prompt `prompt-systeme-B-proxy.txt` (97ecfc796a0b).
- Essai T02 B (datapack v3, qui contenait déjà la fiche T02 : essai de fumée, PAS une mesure) : 2 outils vus, 6 étapes, accepté,
  REUSED juste, **30 550 tokens (0,0019 $)** contre 36 k en v3 (Meko direct) et 14 k pour A. Gain du proxy : −15 % seulement.
- Lecture : le surcoût de B n'était PAS surtout le schéma de l'outil Meko. C'est le contexte relu à chaque tour (résultat de recherche
  ≈ 700 tokens + prompt plus long + un tour de plus). À étapes égales, B coûte ≈ +1,4 k tokens par tour. **B ne peut battre A en tokens
  que s'il lui épargne des étapes** : donc sur les familles où A cherche longtemps (F02-F07), pas sur F01. La promesse s'écrit ainsi.
- Note : l'essai a ajouté une 2e fiche T02 au datapack v3 (registre : T01, T02, T05, T11, T02). Le vrai rejeu se fera sur un datapack neuf.
