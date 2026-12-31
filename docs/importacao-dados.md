# Importação dos dados do Base44 (fase 8)

Feita a 31/12/2026 a partir da app Base44 (só leitura; nada foi alterado no Base44).
IDs e datas originais mantidos. **Os automatismos (emails) ficaram todos desligados** durante e depois
da importação, para os clientes não receberem emails em duplicado enquanto o Base44 continua ativo.
Voltam a ser ligados no lançamento (ver `docs/automatismos.md`).

| Tabela | Registos | Notas |
|---|---|---|
| booking | 81 | Todas no passado. Algumas apontam para motoristas antigos já apagados no Base44. |
| driver | 5 | **Sem** `app_password` (não se guardam palavras-passe). |
| client | 26 | |
| price_config | 1 | |
| email_sent | 4 | Histórico de pedidos de feedback já enviados. |
| popular_place | 5 | |
| algarve_news | 70 | 54 ativas (o site mostra-as). |
| private.legacy_users | 15 | Contas a criar no Supabase Auth no lançamento (3+ admins). |

Não importado (de propósito):
- **ClientReminder** (43): só lembretes de datas passadas.
- **RouteDistance** (90): é uma cache de distâncias do Google; volta a encher-se sozinha.
- **DriverLocation** (202): histórico de GPS antigo; o mapa em direto só usa posições recentes.
- PriceRule, Route, Review, ServiceLog, DriverUnavailability: vazias no Base44.

Antes do lançamento, repetir a importação das reservas/clientes novos que entretanto entrarem no Base44
(o `apply_import` ignora os que já existem).
