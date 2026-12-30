import Anthropic from '@anthropic-ai/sdk';
import { Injectable } from '@nestjs/common';

export type Params = Anthropic.Beta.Messages.MessageCreateParamsNonStreaming;
export type Reply = Pick<Anthropic.Beta.Messages.BetaMessage, 'content' | 'stop_reason'> & { usage?: { input_tokens: number; output_tokens: number } };

/** The only place that talks to Claude. Without credentials in the server environment the assistant is off. */
@Injectable()
export class AiModel {
  private client?: Anthropic;
  get configured() { return !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_PROFILE); }
  create(params: Params): Promise<Reply> {
    this.client ??= new Anthropic();
    return this.client.beta.messages.create(params);
  }
}
