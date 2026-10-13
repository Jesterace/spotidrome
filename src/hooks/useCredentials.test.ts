import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useCredentials } from './useCredentials';
import { useAuthStore } from '../store/authStore';

describe('useCredentials hook', () => {
  beforeEach(() => {
    // Reset the store state before each test
    useAuthStore.setState({ credentials: null, isConfigured: false });
    localStorage.clear();
  });

  it('should throw an error if called before authentication', () => {
    // We expect the hook to throw when there are no credentials
    expect(() => {
      renderHook(() => useCredentials());
    }).toThrow('useCredentials called before authentication');
  });

  it('should return credentials when authenticated', () => {
    const mockCredentials = {
      serverUrl: 'http://localhost:4533',
      username: 'testuser',
      password: 'testpassword',
      md5: true,
    };

    // Set credentials in the store
    useAuthStore.setState({ credentials: mockCredentials, isConfigured: true });

    // The hook should return the credentials
    const { result } = renderHook(() => useCredentials());
    expect(result.current).toEqual(mockCredentials);
  });
});
