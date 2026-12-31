-- Decisão do dono (31/12/2026): só um pedido de avaliação por viagem,
-- o automático 2h após a viagem (processPendingReviewRequests).
-- Desliga o envio imediato ao concluir a reserva e o "Sua avaliação importa" 24h depois.
-- (processPendingReviewRequests continua a usar a função sendReviewRequest por dentro.)
update private.automations
   set enabled = false,
       description = description || ' — DESLIGADO por decisão do dono (fica só o pedido 2h após a viagem)'
 where name in ('sendReviewRequest', 'sendFeedbackRequest') and enabled;
