# The ears' own classes on real music

OpenMIC-2018 (CC BY 4.0): 3000 training clips to choose each threshold (for 90% precision), 1500 test clips to measure. Church means through the church path (PA or small speaker, measured church room, people, phone). A clip claims a family when a third of its hops do.

| Family | Heard | Test clips with it | YAMNet AP | YAMNet precision | YAMNet recall | mn10 AP | mn10 precision | mn10 recall |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| keys | recorded | 172 of 325 | 84% | 90% | 35% | n/a | n/a | n/a |
| keys | church | 172 of 325 | 71% | 82% | 8% | n/a | n/a | n/a |
| drums | recorded | 144 of 210 | 93% | 86% | 98% | n/a | n/a | n/a |
| drums | church | 144 of 210 | 83% | 90% | 26% | n/a | n/a | n/a |
| bass | recorded | 52 of 133 | 53% | n/a | 0% | n/a | n/a | n/a |
| bass | church | 52 of 133 | 45% | n/a | 0% | n/a | n/a | n/a |
| guitars | recorded | 90 of 126 | 100% | 95% | 100% | n/a | n/a | n/a |
| guitars | church | 90 of 126 | 92% | 100% | 11% | n/a | n/a | n/a |
| voices | recorded | 74 of 122 | 99% | 91% | 97% | n/a | n/a | n/a |
| voices | church | 74 of 122 | 82% | 84% | 49% | n/a | n/a | n/a |
| strings | recorded | 110 of 255 | 90% | 93% | 48% | n/a | n/a | n/a |
| strings | church | 110 of 255 | 61% | 100% | 4% | n/a | n/a | n/a |
| horns | recorded | 195 of 431 | 85% | 91% | 37% | n/a | n/a | n/a |
| horns | church | 195 of 431 | 53% | n/a | 0% | n/a | n/a | n/a |
| woodwind | recorded | 82 of 301 | 49% | n/a | 0% | n/a | n/a | n/a |
| woodwind | church | 82 of 301 | 41% | n/a | 0% | n/a | n/a | n/a |
| organ | recorded | 28 of 116 | 61% | n/a | 0% | n/a | n/a | n/a |
| organ | church | 28 of 116 | 37% | n/a | 0% | n/a | n/a | n/a |
| piano | recorded | 59 of 105 | 96% | 77% | 98% | n/a | n/a | n/a |
| piano | church | 59 of 105 | 92% | 81% | 92% | n/a | n/a | n/a |

IRMAS testing part 1 (807 excerpts, every predominant instrument labelled; measuring only). Thresholds are the ones chosen on OpenMIC training clips above, unchanged.

| Family | Heard | Excerpts with it | YAMNet AP | YAMNet precision | YAMNet recall | mn10 AP | mn10 precision | mn10 recall |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| keys | recorded | 445 of 807 | 88% | 97% | 7% | n/a | n/a | n/a |
| keys | church | 445 of 807 | 69% | 90% | 2% | n/a | n/a | n/a |
| guitars | recorded | 370 of 807 | 70% | 53% | 75% | n/a | n/a | n/a |
| guitars | church | 370 of 807 | 57% | 81% | 5% | n/a | n/a | n/a |
| voices | recorded | 229 of 807 | 95% | 52% | 95% | n/a | n/a | n/a |
| voices | church | 229 of 807 | 54% | 47% | 56% | n/a | n/a | n/a |
| strings | recorded | 55 of 807 | 14% | 100% | 4% | n/a | n/a | n/a |
| strings | church | 55 of 807 | 6% | 0% | 0% | n/a | n/a | n/a |
| horns | recorded | 208 of 807 | 82% | 89% | 73% | n/a | n/a | n/a |
| horns | church | 208 of 807 | 44% | n/a | 0% | n/a | n/a | n/a |
| woodwind | recorded | 36 of 807 | 12% | n/a | 0% | n/a | n/a | n/a |
| woodwind | church | 36 of 807 | 11% | n/a | 0% | n/a | n/a | n/a |
| organ | recorded | 91 of 807 | 29% | n/a | 0% | n/a | n/a | n/a |
| organ | church | 91 of 807 | 15% | n/a | 0% | n/a | n/a | n/a |
| piano | recorded | 367 of 807 | 78% | 61% | 94% | n/a | n/a | n/a |
| piano | church | 367 of 807 | 63% | 62% | 46% | n/a | n/a | n/a |

Bars chosen on OpenMIC training clips through the church path (YAMNet), measured through the church path.

| Family | Aimed precision | Bar | OpenMIC test precision | OpenMIC test recall | IRMAS precision | IRMAS recall |
| --- | --- | --- | --- | --- | --- | --- |
| keys | 80% | 0.006 | 73% | 46% | 74% | 22% |
| keys | 85% | 0.013 | 80% | 23% | 80% | 7% |
| keys | 90% | 0.034 | 82% | 8% | 90% | 2% |
| drums | 80% | 0.000 | 79% | 72% | n/a | n/a |
| drums | 85% | 0.001 | 84% | 50% | n/a | n/a |
| drums | 90% | 0.002 | 90% | 26% | n/a | n/a |
| bass | 80% | n/a | n/a | n/a | n/a | n/a |
| bass | 85% | n/a | n/a | n/a | n/a | n/a |
| bass | 90% | n/a | n/a | n/a | n/a | n/a |
| guitars | 80% | 0.002 | 85% | 83% | 51% | 59% |
| guitars | 85% | 0.004 | 93% | 56% | 65% | 31% |
| guitars | 90% | 0.025 | 100% | 11% | 81% | 5% |
| voices | 80% | 0.004 | 75% | 70% | 31% | 76% |
| voices | 85% | 0.009 | 76% | 53% | 38% | 69% |
| voices | 90% | 0.017 | 84% | 49% | 47% | 56% |
| strings | 80% | 0.012 | 62% | 15% | 3% | 4% |
| strings | 85% | 0.014 | 70% | 13% | 2% | 2% |
| strings | 90% | 0.036 | 100% | 4% | 0% | 0% |
| horns | 80% | n/a | n/a | n/a | n/a | n/a |
| horns | 85% | n/a | n/a | n/a | n/a | n/a |
| horns | 90% | n/a | n/a | n/a | n/a | n/a |
| woodwind | 80% | n/a | n/a | n/a | n/a | n/a |
| woodwind | 85% | n/a | n/a | n/a | n/a | n/a |
| woodwind | 90% | n/a | n/a | n/a | n/a | n/a |
| organ | 80% | n/a | n/a | n/a | n/a | n/a |
| organ | 85% | n/a | n/a | n/a | n/a | n/a |
| organ | 90% | n/a | n/a | n/a | n/a | n/a |
| piano | 80% | 0.001 | 75% | 97% | 55% | 78% |
| piano | 85% | 0.002 | 80% | 95% | 59% | 61% |
| piano | 90% | 0.002 | 81% | 92% | 62% | 46% |
