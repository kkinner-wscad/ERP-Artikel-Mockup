export type QaResponse = {
  status: number;
  statusText: string;
  headers: [string, string][];
  body: string;
};

export type QaExchange = {
  id: number;
  method: string;
  url: string;
  requestBody?: string;
  startedAt: string;
  duration: number;
  response?: QaResponse;
  error?: string;
};
