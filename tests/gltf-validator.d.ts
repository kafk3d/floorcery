declare module 'gltf-validator' {
  const validator: {
    validateBytes(
      data: Uint8Array,
      options?: { uri?: string; maxIssues?: number },
    ): Promise<{ issues: { numErrors: number; numWarnings: number; messages: unknown[] } }>;
  };
  export default validator;
}
