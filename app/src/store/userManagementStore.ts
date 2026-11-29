import { useState, useEffect } from 'react';
import type { User, UserCategory, UserRole } from '@/types';
import { mockUsers } from '@/data/mockData';
import { getRoleCategory, getUserCategory, normalizeDepartment } from '@/utils/userCategory';
import { accountRequest } from '@/utils/accountApi';

interface UserManagementState {
  users: User[];
  registerUser: (data: {
    email: string;
    name: string;
    role: UserRole;
    userType: UserCategory;
    department: string;
    phone: string;
    password: string;
    createdBy: string;
    clientId?: string;
    truckSize?: User['truckSize'];
  }) => Promise<User>;
  updateUser: (userId: string, data: Partial<User>) => Promise<void>;
  deactivateUser: (userId: string) => Promise<void>;
  activateUser: (userId: string) => Promise<void>;
  getUserById: (id: string) => User | undefined;
  getAllUsers: () => User[];
  getActiveUsers: () => User[];
  getUsersByRole: (role: UserRole) => User[];
  getUsersByDepartment: (department: string) => User[];
}

// Load state from localStorage or use defaults
const normalizeManagedUser = (user: User): User => {
  const legacyDepartment = user.department;
  const truckSize = user.truckSize || (user.role === 'driver' && ['Transport', 'Transportation'].includes(legacyDepartment || '') ? 'BIG' : undefined);
  const department = user.role === 'driver' && truckSize
    ? truckSize === 'SMALL' ? 'Human Resources' : 'Transportation'
    : normalizeDepartment(legacyDepartment, user.role);
  return {
    ...user,
    ...(truckSize ? { truckSize } : {}),
    userType: user.userType || getUserCategory(user),
    department,
    createdAt: new Date(user.createdAt),
    updatedAt: new Date(user.updatedAt),
  };
};

const loadState = () => {
  if (typeof window === 'undefined') {
    return { users: mockUsers.map(normalizeManagedUser) };
  }

  try {
    const savedState = localStorage.getItem('userManagementStore');
    if (savedState) {
      const parsed = JSON.parse(savedState);
      const users = parsed.users
        .filter((u: any) => !(u.role === 'contact_person' && (u.email?.toLowerCase() === 'contact_person@company.com' || u.id === '18')))
        .map((u: User) => normalizeManagedUser(u));
      const seededAccountsClerk = mockUsers.find((user) => user.role === 'accounts_clerk');
      if (seededAccountsClerk && !users.some((user: User) => user.email === seededAccountsClerk.email)) users.push(seededAccountsClerk);
      if (users.length !== parsed.users.length) {
        localStorage.setItem('userManagementStore', JSON.stringify({ users }));
        const credentials = JSON.parse(localStorage.getItem('userCredentials') || '{}');
        delete credentials['contact_person@company.com'];
        localStorage.setItem('userCredentials', JSON.stringify(credentials));
      }
      return { users };
    }
  } catch (error) {
    console.error('Error loading user management state:', error);
  }

  return { users: mockUsers.map(normalizeManagedUser) };
};

// Save state to localStorage
const saveState = (state: any) => {
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem('userManagementStore', JSON.stringify(state));
    } catch (error) {
      console.error('Error saving user management state:', error);
    }
  }
};

let state: {
  users: User[];
} = loadState();

export const getManagedUsersSnapshot = () => state.users;

export async function syncManagedUsers() {
  const { users } = await accountRequest<{ users: User[] }>('directory');
  if (typeof window !== 'undefined' && localStorage.getItem('userCredentials') && !localStorage.getItem('legacyUserManagementStore')) {
    const previous = localStorage.getItem('userManagementStore');
    if (previous) localStorage.setItem('legacyUserManagementStore', previous);
  }
  state = { users: users.map(normalizeManagedUser) };
  notify();
}

const listeners = new Set<() => void>();
const notify = () => {
  saveState(state);
  listeners.forEach(fn => fn());
};

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== 'userManagementStore') return;
    state = loadState();
    listeners.forEach((listener) => listener());
  });
}

export const useUserManagementStore = (): UserManagementState => {
  const [, setTick] = useState(0);
  
  useEffect(() => {
    const listener = () => setTick(t => t + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  return {
    get users() {
      return state.users;
    },

    registerUser: async (data) => {
      // Check if email already exists
      const normalizedEmail = data.email.trim().toLowerCase();
      const existingUser = state.users.find(u => u.email.toLowerCase() === normalizedEmail);
      if (existingUser) {
        throw new Error('Email already exists');
      }
      if ((data.role === 'contact_person' || data.role === 'customer') && !data.clientId) {
        throw new Error('Assign this account to a client');
      }
      if (getRoleCategory(data.role) !== data.userType) {
        throw new Error('The selected user type does not match the assigned system role');
      }
      if (data.role === 'driver' && !data.truckSize) {
        throw new Error('Choose a truck class for this driver');
      }

      if (state.users.some((account) => account.email.toLowerCase() === normalizedEmail)) throw new Error('Email already exists');
      const { user: newUser } = await accountRequest<{ user: User }>('register', {
        ...data, email: normalizedEmail,
        department: data.role === 'driver' ? (data.truckSize === 'SMALL' ? 'Human Resources' : 'Transportation') : normalizeDepartment(data.department, data.role),
      });
      state = { users: [...state.users, normalizeManagedUser(newUser)] };
      notify();
      return newUser;
    },

    updateUser: async (userId, data) => {
      const { user } = await accountRequest<{ user: User }>('update', { id: userId, changes: data });
      state = {
        ...state,
        users: state.users.map((u: User) =>
          u.id === userId
            ? normalizeManagedUser(user)
            : u
        ),
      };
      notify();
    },

    deactivateUser: async (userId) => {
      const { user } = await accountRequest<{ user: User }>('set-active', { id: userId, active: false });
      state = {
        ...state,
        users: state.users.map((u: User) =>
          u.id === userId ? normalizeManagedUser(user) : u
        ),
      };
      notify();
    },

    activateUser: async (userId) => {
      const { user } = await accountRequest<{ user: User }>('set-active', { id: userId, active: true });
      state = {
        ...state,
        users: state.users.map((u: User) =>
          u.id === userId ? normalizeManagedUser(user) : u
        ),
      };
      notify();
    },

    getUserById: (id) => {
      return state.users.find((u: User) => u.id === id);
    },

    getAllUsers: () => {
      return [...state.users].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    },

    getActiveUsers: () => {
      return state.users
        .filter((u: User) => u.isActive)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    },

    getUsersByRole: (role) => {
      return state.users
        .filter((u: User) => u.role === role)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    },

    getUsersByDepartment: (department) => {
      return state.users
        .filter((u: User) => u.department === department)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    },
  };
};
