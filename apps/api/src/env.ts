/** Bindings/variáveis que a Cloudflare injeta no Worker. */
export interface Bindings {
  DB: D1Database;
  // Opcional até o R2 ser ativado no painel da Cloudflare; sem o binding,
  // anexos respondem ARMAZENAMENTO_INDISPONIVEL em vez de quebrar o sistema.
  FILES?: R2Bucket;
  ASSETS: Fetcher;
  JWT_SECRET: string;
  APP_NAME?: string;
  // Envio de e-mail (verificação de cadastro e recuperação de senha).
  // Tudo opcional: sem provedor configurado o sistema NÃO finge enviar —
  // cadastro público fica pendente de verificação e a resposta avisa
  // (emailDeliveryConfigured=false). EMAIL_API_KEY é segredo: fica em
  // .dev.vars (local) / `wrangler secret put EMAIL_API_KEY` (produção),
  // nunca no wrangler.toml nem no código.
  EMAIL_PROVIDER?: string; // 'resend' | 'brevo'
  EMAIL_API_KEY?: string;
  EMAIL_FROM?: string; // remetente verificado no provedor
  EMAIL_FROM_NAME?: string; // nome exibido do remetente (opcional)
  // Código por WhatsApp via WAHA (servidor externo da dona). Tudo
  // opcional: sem WAHA configurado, o canal aparece como indisponível
  // e nenhum envio é fingido. WAHA_API_KEY é segredo (wrangler secret).
  WAHA_BASE_URL?: string; // ex.: https://waha.seudominio.com
  WAHA_API_KEY?: string;
  WAHA_SESSION?: string; // padrão "default"
  // Só testes locais: '1' enfileira webhook sem chamar endereço externo.
  WEBHOOKS_DESATIVADOS?: string;
  // Setup de instalação nova (5A): token temporário como segredo do
  // ambiente OU hash+expiração gravados no banco pelo provisionamento.
  // Nunca no wrangler.toml/código; depois do setup ele é recusado.
  SETUP_TOKEN?: string;
  SETUP_TOKEN_EXPIRES_AT?: string;
  // Licença local (5C): chave PÚBLICA Ed25519 (JWK JSON ou 32 bytes
  // base64url). Não é segredo, mas só muda por ambiente/build — nunca
  // pela tela. A privada nunca entra na instalação.
  LICENSE_PUBLIC_KEY?: string;
  // Heartbeat ao painel central (5D): DESLIGADO por padrão. Só liga
  // com CENTRAL_HEARTBEAT_ENABLED='1' + URL HTTPS + chave privada
  // Ed25519 própria da instalação como segredo. Payload é só
  // metadado (lista fechada); central fora não derruba a gráfica.
  CENTRAL_HEARTBEAT_ENABLED?: string;
  CENTRAL_URL?: string;
  CENTRAL_HEARTBEAT_PRIVATE_KEY?: string;
  CENTRAL_LAST_BACKUP_AT?: string;
  CENTRAL_DATABASE_BYTES_APPROX?: string;
}
