# Automatismos (fase 7)

Substituem os "workflows" do Base44. Estão na migração `supabase/migrations/20261231010000_automatismos.sql`.

| Automatismo | Quando | Estado |
|---|---|---|
| notifyBookingCreated: confirmação + voucher ao cliente | nova reserva | ligado |
| notifyAdminNewBooking: aviso detalhado ao admin | nova reserva | ligado |
| notifyDriverAssigned: email ao motorista | motorista atribuído/mudado | ligado (no Base44 estava duplicado; aqui existe uma só vez) |
| sendReviewRequest: "Como foi a sua viagem?" | reserva marcada como concluída | desligado (decisão do dono, 31/12/2026) |
| processPendingReviewRequests: avaliação Google | a cada 30 min (2h após a viagem) | ligado: é o único pedido de avaliação |
| sendFeedbackRequest: "Sua avaliação importa" | de hora a hora (24h após a viagem) | desligado (decisão do dono, 31/12/2026) |
| sendClientReminder: lembrete ao cliente | de hora a hora (24h antes) | ligado |
| sendDriverReminder: lembrete ao motorista | a cada 5 min (1h antes) | ligado |
| syncBookingToCalendar: Google Calendar | reserva criada/alterada | desligado (por configurar) |
| syncAlgarveCalendar: eventos do Algarve | diário 07:00 UTC | desligado (por configurar) |
| syncAlgarveNews: notícias por IA | diário 08:00 UTC | desligado (por configurar) |

Testado a 31/12/2026: as quatro chamadas por evento responderam 200 e as tarefas periódicas também.

## Ligar e desligar

No Supabase → SQL Editor:

```sql
-- ver o estado
select * from private.automations order by name;
-- desligar um
update private.automations set enabled = false where name = 'sendFeedbackRequest';
-- desligar tudo (ex.: durante a importação das reservas antigas, para não enviar emails)
update private.automations set enabled = false;
```

O segredo interno (`x-internal-secret`) é gerado e guardado no Vault da base de dados; as funções leem-no de lá. Ninguém o precisa de copiar.
