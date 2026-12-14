export const AppState = { addEventListener: () => ({ remove() {} }), currentState: 'active' };
export const Platform = { OS: 'web', select: (o) => o.web ?? o.default };
