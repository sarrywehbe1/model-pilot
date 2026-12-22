export type Offer = { tokens: number; isCold: boolean }
export type Said = { text: string; isError: boolean; isAuto: boolean }

declare module 'claude-code' {
  interface PluginState {
    'model-pilot-button': { offer: Offer | null; quietUntil: number; said: Said | null }
  }
}
