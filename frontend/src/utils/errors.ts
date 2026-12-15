import axios from 'axios';

export interface ApiErrorInfo {
  message: string;
  code?: string;
  status?: number;
}

/**
 * Converts any thrown error into a human-readable message.
 * Never shows raw "Request failed with status code 400" to the user.
 */
export function getApiError(err: unknown): ApiErrorInfo {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as { message?: string; code?: string } | undefined;
    if (data?.message) return { message: data.message, code: data.code, status: err.response?.status };
    if (!err.response) {
      return { message: 'Cannot reach the server. Check your connection and try again.', code: 'NETWORK_ERROR' };
    }
    if (err.response.status >= 500) {
      return { message: 'Something went wrong on our side. Please try again.', code: 'SERVER_ERROR', status: 500 };
    }
    return { message: 'Something went wrong. Please try again.', status: err.response.status };
  }
  if (err instanceof Error && err.message) return { message: err.message };
  return { message: 'Something went wrong. Please try again.' };
}
