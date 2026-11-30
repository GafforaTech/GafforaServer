export type EmailTemplate = 'verification' | 'reset' | 'welcome' | 'passwordChanged' | 'security';
export interface MailRequest {
  to: string;
  template: EmailTemplate;
  variables: Record<string, string>;
}
export interface RenderedMail {
  subject: string;
  text: string;
  html: string;
}
export interface MailProvider {
  send(to: string, message: RenderedMail, id: string): Promise<void>;
}
