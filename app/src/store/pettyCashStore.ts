import { useState, useEffect } from 'react';
import type { FundingSource, PettyCashRequest, PettyCashRequestComment, PettyCashStatus } from '@/types';
import { mockPettyCashRequests, getUserById } from '@/data/mockData';
import { getManagedUsersSnapshot } from '@/store/userManagementStore';
import { getInitialPettyCashRoute } from '@/utils/requestRouting';

interface PettyCashState {
  requests: PettyCashRequest[];
  createRequest: (data: {
    fileId?: string;
    requestedBy: string;
    amount: number;
    currency: string;
    description: string;
    attachmentUrl?: string;
  }) => PettyCashRequest;
  updateStatus: (
    requestId: string,
    newStatus: PettyCashStatus,
    data?: {
      managerId?: string;
      managerComment?: string;
      declarationManagerId?: string;
      declarationManagerComment?: string;
      cooId?: string;
      cooComment?: string;
      financeManagerId?: string;
      financeComment?: string;
      cashierId?: string;
      paymentReference?: string;
      paymentSource?: FundingSource;
      hrManagerId?: string;
      hrComment?: string;
    }
  ) => void;
  addComment: (requestId: string, userId: string, comment: string) => void;
  deleteRequest: (requestId: string) => void;
  getRequestById: (id: string) => PettyCashRequest | undefined;
  getRequestsByFile: (fileId: string) => PettyCashRequest[];
  getRequestsByRequester: (requesterId: string) => PettyCashRequest[];
  getPendingApprovalsForManager: (managerId: string) => PettyCashRequest[];
  getPendingApprovalsForDeclarationManager: () => PettyCashRequest[];
  getPendingApprovalsForHR: () => PettyCashRequest[];
  getPendingApprovalsForCOO: () => PettyCashRequest[];
  getPendingPayments: () => PettyCashRequest[];
}

const generateRequestNumber = (): string => {
  const year = new Date().getFullYear();
  const random = Math.floor(Math.random() * 9000) + 1000;
  return `PCR-${year}-${random}`;
};

// Load state from localStorage or use defaults
const loadPettyCashState = () => {
  if (typeof window === 'undefined') {
    return {
      requests: mockPettyCashRequests,
    };
  }

  try {
    const savedState = localStorage.getItem('pettyCashStore');
    if (savedState) {
      const parsed = JSON.parse(savedState);
      return {
        requests: parsed.requests.map((r: any) => {
          const savedComments: PettyCashRequestComment[] = (r.comments || []).map((comment: any) => ({ ...comment, createdAt: new Date(comment.createdAt) }));
          const legacyComments: PettyCashRequestComment[] = [
            ['hrManagerId', 'hrComment', 'hrActionAt', 'HR review'],
            ['managerId', 'managerComment', 'managerActionAt', 'Manager review'],
            ['declarationManagerId', 'declarationManagerComment', 'declarationManagerActionAt', 'Declaration Manager review'],
            ['cooId', 'cooComment', 'cooActionAt', 'COO review'],
            ['financeManagerId', 'financeComment', 'financeActionAt', 'Finance review'],
          ].flatMap(([actorKey, commentKey, dateKey, action]) => r[commentKey] ? [{
            id: `legacy-${actorKey}-${r.id}`, userId: r[actorKey] || r.requestedBy, comment: r[commentKey],
            createdAt: new Date(r[dateKey] || r.updatedAt || r.createdAt), kind: 'APPROVAL' as const, action,
          }] : []);
          return {
            ...r,
            createdAt: new Date(r.createdAt),
            updatedAt: new Date(r.updatedAt),
            managerActionAt: r.managerActionAt ? new Date(r.managerActionAt) : undefined,
            cooActionAt: r.cooActionAt ? new Date(r.cooActionAt) : undefined,
            financeActionAt: r.financeActionAt ? new Date(r.financeActionAt) : undefined,
            paidAt: r.paidAt ? new Date(r.paidAt) : undefined,
            comments: savedComments.length ? savedComments : legacyComments,
          };
        }),
      };
    }
  } catch (error) {
    console.error('Error loading petty cash state:', error);
  }

  return {
    requests: mockPettyCashRequests,
  };
};

// Save state to localStorage
const savePettyCashState = (state: any) => {
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem('pettyCashStore', JSON.stringify(state));
    } catch (error) {
      console.error('Error saving petty cash state:', error);
    }
  }
};

let state = loadPettyCashState();

const listeners = new Set<() => void>();

// Cache for enriched requests to prevent infinite re-renders
let cachedEnrichedRequests: any[] = [];
let requestsCacheInvalidated = true;

const notify = () => {
  savePettyCashState(state);
  requestsCacheInvalidated = true; // Invalidate cache when state changes
  listeners.forEach(fn => fn());
};

export const usePettyCashStore = (): PettyCashState => {
  const [, setTick] = useState(0);
  
  useEffect(() => {
    const listener = () => setTick(t => t + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  return {
    get requests() { 
      // Return cached requests if cache is still valid
      if (!requestsCacheInvalidated && cachedEnrichedRequests.length === state.requests.length) {
        return cachedEnrichedRequests;
      }
      
      cachedEnrichedRequests = state.requests.map((r: PettyCashRequest) => ({
        ...r,
        requester: getUserById(r.requestedBy),
        hrManager: r.hrManagerId ? getUserById(r.hrManagerId) : undefined,
        manager: r.managerId ? getUserById(r.managerId) : undefined,
        declarationManager: r.declarationManagerId ? getUserById(r.declarationManagerId) : undefined,
        coo: r.cooId ? getUserById(r.cooId) : undefined,
        financeManager: r.financeManagerId ? getUserById(r.financeManagerId) : undefined,
        cashier: r.cashierId ? getUserById(r.cashierId) : undefined,
      }));
      requestsCacheInvalidated = false;
      return cachedEnrichedRequests;
    },

    createRequest: (data) => {
      // Validate required fields
      if (!data.description || data.description.trim().length === 0) {
        throw new Error('Description is required');
      }
      if (!Number.isFinite(data.amount) || data.amount <= 0) {
        throw new Error('Amount must be greater than 0');
      }
      if (!data.currency || data.currency.trim().length === 0) {
        throw new Error('Currency is required');
      }

      const requester = getUserById(data.requestedBy);
      if (!requester) throw new Error('Requesting user could not be found');
      const approvalRoute = getInitialPettyCashRoute(requester, getManagedUsersSnapshot());

      const newRequest: PettyCashRequest = {
        id: Math.random().toString(36).substr(2, 9),
        requestNumber: generateRequestNumber(),
        ...data,
        ...approvalRoute,
        status: approvalRoute.status,
        comments: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      state = {
        ...state,
        requests: [...state.requests, newRequest],
      };
      notify();
      return newRequest;
    },

    updateStatus: (requestId, newStatus, data = {}) => {
      state = {
        ...state,
        requests: state.requests.map((r: PettyCashRequest) => {
          if (r.id !== requestId) return r;
          const now = new Date();
          const commentByStage = data.hrComment || data.managerComment || data.declarationManagerComment || data.cooComment || data.financeComment || '';
          const actorId = data.hrManagerId || data.managerId || data.declarationManagerId || data.cooId || data.financeManagerId || data.cashierId || r.requestedBy;
          const action = newStatus.replace(/_/g, ' ').toLowerCase();
          const event: PettyCashRequestComment = {
            id: crypto.randomUUID(), userId: actorId, comment: commentByStage.trim() || `Request moved to ${action}.`,
            createdAt: now, kind: 'APPROVAL', action,
          };
          return {
                ...r,
                ...data,
                status: newStatus,
                updatedAt: now,
                comments: [...(r.comments || []), event],
                ...(data.hrManagerId && { hrActionAt: now }),
                ...(data.managerId && { managerActionAt: now }),
                ...(data.declarationManagerId && { declarationManagerActionAt: now }),
                ...(data.cooId && { cooActionAt: now }),
                ...(data.financeManagerId && { financeActionAt: now }),
                ...(data.cashierId && { paidAt: now }),
          };
        }),
      };
      notify();
    },

    addComment: (requestId, userId, comment) => {
      const text = comment.trim();
      if (!text) return;
      const entry: PettyCashRequestComment = { id: crypto.randomUUID(), userId, comment: text, createdAt: new Date(), kind: 'DISCUSSION' };
      state = { ...state, requests: state.requests.map((request: PettyCashRequest) => request.id === requestId ? { ...request, comments: [...(request.comments || []), entry], updatedAt: new Date() } : request) };
      notify();
    },

    deleteRequest: (requestId) => {
      state = {
        ...state,
        requests: state.requests.filter((r: PettyCashRequest) => r.id !== requestId),
      };
      notify();
    },

    getRequestById: (id) => {
      const request = state.requests.find((r: PettyCashRequest) => r.id === id);
      if (request) {
        return {
          ...request,
          requester: getUserById(request.requestedBy),
          hrManager: request.hrManagerId ? getUserById(request.hrManagerId) : undefined,
          manager: request.managerId ? getUserById(request.managerId) : undefined,
          declarationManager: request.declarationManagerId ? getUserById(request.declarationManagerId) : undefined,
          coo: request.cooId ? getUserById(request.cooId) : undefined,
          financeManager: request.financeManagerId ? getUserById(request.financeManagerId) : undefined,
          cashier: request.cashierId ? getUserById(request.cashierId) : undefined,
        };
      }
      return undefined;
    },

    getRequestsByFile: (fileId) => {
      return state.requests
        .filter((r: PettyCashRequest) => r.fileId === fileId)
        .map((r: PettyCashRequest) => ({
          ...r,
          requester: getUserById(r.requestedBy),
          hrManager: r.hrManagerId ? getUserById(r.hrManagerId) : undefined,
          manager: r.managerId ? getUserById(r.managerId) : undefined,
          declarationManager: r.declarationManagerId ? getUserById(r.declarationManagerId) : undefined,
          coo: r.cooId ? getUserById(r.cooId) : undefined,
          financeManager: r.financeManagerId ? getUserById(r.financeManagerId) : undefined,
          cashier: r.cashierId ? getUserById(r.cashierId) : undefined,
        }));
    },

    getRequestsByRequester: (requesterId) => {
      return state.requests
        .filter((r: PettyCashRequest) => r.requestedBy === requesterId)
        .map((r: PettyCashRequest) => ({
          ...r,
          requester: getUserById(r.requestedBy),
          hrManager: r.hrManagerId ? getUserById(r.hrManagerId) : undefined,
          manager: r.managerId ? getUserById(r.managerId) : undefined,
          declarationManager: r.declarationManagerId ? getUserById(r.declarationManagerId) : undefined,
          coo: r.cooId ? getUserById(r.cooId) : undefined,
          financeManager: r.financeManagerId ? getUserById(r.financeManagerId) : undefined,
          cashier: r.cashierId ? getUserById(r.cashierId) : undefined,
        }));
    },

    getPendingApprovalsForManager: () => {
      return state.requests
        .filter((r: PettyCashRequest) => r.status === 'PENDING_MANAGER_APPROVAL')
        .map((r: PettyCashRequest) => ({
          ...r,
          requester: getUserById(r.requestedBy),
          hrManager: r.hrManagerId ? getUserById(r.hrManagerId) : undefined,
          manager: r.managerId ? getUserById(r.managerId) : undefined,
          declarationManager: r.declarationManagerId ? getUserById(r.declarationManagerId) : undefined,
          coo: r.cooId ? getUserById(r.cooId) : undefined,
          financeManager: r.financeManagerId ? getUserById(r.financeManagerId) : undefined,
          cashier: r.cashierId ? getUserById(r.cashierId) : undefined,
        }));
    },

    getPendingApprovalsForDeclarationManager: () => {
      return state.requests
        .filter((r: PettyCashRequest) => r.status === 'PENDING_DECLARATION_MANAGER_APPROVAL')
        .map((r: PettyCashRequest) => ({
          ...r,
          requester: getUserById(r.requestedBy),
          hrManager: r.hrManagerId ? getUserById(r.hrManagerId) : undefined,
          manager: r.managerId ? getUserById(r.managerId) : undefined,
          declarationManager: r.declarationManagerId ? getUserById(r.declarationManagerId) : undefined,
          coo: r.cooId ? getUserById(r.cooId) : undefined,
          financeManager: r.financeManagerId ? getUserById(r.financeManagerId) : undefined,
          cashier: r.cashierId ? getUserById(r.cashierId) : undefined,
        }));
    },

    getPendingApprovalsForHR: () => {
      return state.requests
        .filter((r: PettyCashRequest) => r.status === 'PENDING_HR_APPROVAL')
        .map((r: PettyCashRequest) => ({
          ...r,
          requester: getUserById(r.requestedBy),
          hrManager: r.hrManagerId ? getUserById(r.hrManagerId) : undefined,
          manager: r.managerId ? getUserById(r.managerId) : undefined,
          declarationManager: r.declarationManagerId ? getUserById(r.declarationManagerId) : undefined,
          coo: r.cooId ? getUserById(r.cooId) : undefined,
          financeManager: r.financeManagerId ? getUserById(r.financeManagerId) : undefined,
          cashier: r.cashierId ? getUserById(r.cashierId) : undefined,
        }));
    },

    getPendingApprovalsForCOO: () => {
      return state.requests
        .filter((r: PettyCashRequest) => r.status === 'PENDING_COO_APPROVAL')
        .map((r: PettyCashRequest) => ({
          ...r,
          requester: getUserById(r.requestedBy),
          hrManager: r.hrManagerId ? getUserById(r.hrManagerId) : undefined,
          manager: r.managerId ? getUserById(r.managerId) : undefined,
          declarationManager: r.declarationManagerId ? getUserById(r.declarationManagerId) : undefined,
          coo: r.cooId ? getUserById(r.cooId) : undefined,
          financeManager: r.financeManagerId ? getUserById(r.financeManagerId) : undefined,
          cashier: r.cashierId ? getUserById(r.cashierId) : undefined,
        }));
    },

    getPendingPayments: () => {
      return state.requests
        .filter((r: PettyCashRequest) => r.status === 'PENDING_PAYMENT')
        .map((r: PettyCashRequest) => ({
          ...r,
          requester: getUserById(r.requestedBy),
          hrManager: r.hrManagerId ? getUserById(r.hrManagerId) : undefined,
          manager: r.managerId ? getUserById(r.managerId) : undefined,
          declarationManager: r.declarationManagerId ? getUserById(r.declarationManagerId) : undefined,
          coo: r.cooId ? getUserById(r.cooId) : undefined,
          financeManager: r.financeManagerId ? getUserById(r.financeManagerId) : undefined,
          cashier: r.cashierId ? getUserById(r.cashierId) : undefined,
        }));
    },
  };
};
