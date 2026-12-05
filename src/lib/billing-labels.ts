/** Navne på betalingshændelser (bruges på Betaling og i loggen). */
export const EVENT_LABEL: Record<string, string> = {
  checkout_started: "Betaling startet",
  checkout_done: "Kom tilbage fra betaling",
  demo_activated: "Testbetaling gennemført",
  demo_canceled: "Testabonnement opsagt",
  manual_granted: "Pro givet manuelt",
  trial_granted: "Gjort til Testpilot",
  coupon_used: "Rabatkode brugt",
  manual_removed: "Pro fjernet",
  prepaid_paid: "Periode betalt",
  subscription_canceled: "Abonnement opsagt",
  ORDER_COMPLETED: "Betaling gennemført",
  ORDER_AUTHORISED: "Betaling godkendt",
  ORDER_CANCELLED: "Betaling annulleret",
  ORDER_PAYMENT_DECLINED: "Betaling afvist",
  ORDER_PAYMENT_FAILED: "Betaling mislykkedes",
};
