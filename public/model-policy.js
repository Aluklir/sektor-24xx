export const isRpLab = id => /^rp[\s._-]*lab(?:\/|$)/i.test(id || '');

// Rank base chat models only. Named routes remain available through custom IDs.
export const recommendations = {
  gmModel: [
    'google/gemini-4-hydrogen', 'anthropic/claude-sonnet-5.5', 'anthropic/claude-opus-5.6',
    'openai/gpt-6.3-astra', 'z-ai/glm-5.4', 'openai/gpt-6.2-sol',
    'google/gemini-4-carbon', 'google/gemini-4-neon', 'moonshotai/kimi-k3.1-pro', 'x-ai/grok-4.7'
  ],
  memoryModel: [
    'deepseek/deepseek-v4.1-flash', 'z-ai/glm-5.3-flash', 'openai/gpt-6-luna',
    'openai/gpt-6.1-terra', 'deepseek/deepseek-v4.1-flash-1214', 'z-ai/glm-5.4',
    'google/gemini-3.8-flash', 'mistralai/mistral-5-flash', 'anthropic/claude-haiku-5.5',
    'deepseek/deepseek-v4-flash', 'google/gemini-3.5-flash-lite', 'minimax/minimax-m3.1-flash'
  ],
  universalModel: [
    'google/gemini-4-hydrogen', 'deepseek/deepseek-v4.1-flash', 'openai/gpt-6.2-sol',
    'anthropic/claude-sonnet-5.5', 'z-ai/glm-5.4', 'openai/gpt-6.1-terra',
    'google/gemini-3.8-flash', 'deepseek/deepseek-v4-pro', 'moonshotai/kimi-k3.1-pro'
  ]
};
