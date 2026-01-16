declare module "zeptomail" {
  export interface EmailAddress {
    address: string;
    name?: string;
  }

  export interface SendMailOptions {
    from: EmailAddress;
    to: Array<{
      email_address: EmailAddress;
    }>;
    subject: string;
    htmlbody?: string;
    textbody?: string;
  }

  export interface SendMailClientOptions {
    url: string;
    token: string;
  }

  export class SendMailClient {
    constructor(options: SendMailClientOptions);
    sendMail(options: SendMailOptions): Promise<any>;
  }
}