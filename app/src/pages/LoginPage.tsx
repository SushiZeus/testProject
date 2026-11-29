import { BrandLogo } from '@/components/BrandLogo';
import { useEffect, useState } from 'react';
import { 
  Mail, Lock, UserCircle, Eye, EyeOff 
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { 
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useAuthStore } from '@/store/authStore';
import { accountRequest } from '@/utils/accountApi';
import type { UserRole } from '@/types';
import { toast } from 'sonner';

const roles: { value: UserRole; label: string }[] = [
  { value: 'documentation_officer', label: 'Documentation Officer' },
  { value: 'declaration_manager', label: 'Declaration Manager' },
  { value: 'declarant', label: 'Declarant' },
  { value: 'operations_manager', label: 'Operations Manager' },
  { value: 'operation_clerk', label: 'Operation Clerk' },
  { value: 'permits_clerk', label: 'Permits Clerk' },
  { value: 'shipping_line_clerk', label: 'Shipping Line Clerk' },
  { value: 'delivery_clerk', label: 'Delivery Clerk' },
  { value: 'transport_manager', label: 'Transport Manager' },
  { value: 'finance_manager', label: 'Finance Manager' },
  { value: 'cashier', label: 'Cashier' },
  { value: 'accounts_clerk', label: 'Accounts Clerk' },
  { value: 'commercial_manager', label: 'Commercial Manager' },
  { value: 'coo', label: 'Chief Operations Officer' },
  { value: 'managing_director', label: 'Managing Director' },
  { value: 'hr_manager', label: 'HR Manager' },
  { value: 'driver', label: 'Driver' },
  { value: 'contact_person', label: 'Contact Person' },
  { value: 'customer', label: 'Customer' },
  { value: 'administrator', label: 'Administrator' },
];

interface LoginPageProps {
  onLogin: () => void;
}

type TestCredential = {
  email: string;
  role: UserRole;
  name: string;
  status: 'original' | 'changed';
  password?: string;
};

export function LoginPage({ onLogin }: LoginPageProps) {
  const { login } = useAuthStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('documentation_officer');
  const [showPassword, setShowPassword] = useState(false);
  const [showTestCredentials, setShowTestCredentials] = useState(false);
  const [testCredentials, setTestCredentials] = useState<TestCredential[]>([]);
  const [testCredentialsError, setTestCredentialsError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [shake, setShake] = useState(false);

  useEffect(() => {
    if (!showTestCredentials) return;
    let active = true;
    accountRequest<{ accounts: TestCredential[] }>('test-credentials')
      .then(({ accounts }) => { if (active) { setTestCredentials(accounts); setTestCredentialsError(''); } })
      .catch((error) => { if (active) setTestCredentialsError(error instanceof Error ? error.message : 'Could not load test accounts'); });
    return () => { active = false; };
  }, [showTestCredentials]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      const success = await login(email, password, role);
      
      if (success) {
        toast.success('Login successful!');
        onLogin();
      } else {
        setShake(true);
        setTimeout(() => setShake(false), 300);
        toast.error('Invalid credentials. Please try again.');
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not reach the local account database.');
    } finally {
      setIsLoading(false);
    }
  };



  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-800 via-slate-700 to-slate-900 p-4">
      {/* Background Pattern */}
      <div className="absolute inset-0 opacity-10">
        <div className="absolute inset-0" style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%23ffffff' fill-opacity='0.4'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E")`,
        }} />
      </div>

      {/* Login Card */}
      <div 
        className={`relative w-full max-w-md bg-white rounded-2xl shadow-2xl overflow-hidden transition-all duration-400 ${
          shake ? 'animate-shake' : 'animate-fade-in-up'
        }`}
      >
        {/* Header */}
        <div className="bg-gradient-to-br from-slate-50 via-orange-50 to-orange-100 p-8 text-center border-b border-orange-200/60">
          <BrandLogo className="max-w-sm mx-auto mb-5 drop-shadow-sm" />
          <h1 className="text-xl font-bold tracking-wide text-slate-800 mb-1">
            DOW ELEF INTERNATIONAL
          </h1>
          <p className="text-slate-600 text-sm">
            Freight Logistics Management System
          </p>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-8 space-y-6">
          {/* Email */}
          <div className="space-y-2">
            <Label htmlFor="email" className="text-gray-700 font-medium">
              Email Address
            </Label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
              <Input
                id="email"
                type="email"
                placeholder="Enter your email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="pl-10 h-12 border-gray-200 focus:border-orange-300 focus:ring-orange-300 transition-all"
                required
              />
            </div>
          </div>

          {/* Password */}
          <div className="space-y-2">
            <Label htmlFor="password" className="text-gray-700 font-medium">
              Password
            </Label>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
              <Input
                id="password"
                type={showPassword ? 'text' : 'password'}
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="pl-10 pr-10 h-12 border-gray-200 focus:border-orange-300 focus:ring-orange-300 transition-all"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
              >
                {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
              </button>
            </div>
          </div>

          {/* Role Selection */}
          <div className="space-y-2">
            <Label htmlFor="role" className="text-gray-700 font-medium">
              Select Role
            </Label>
            <Select value={role} onValueChange={(v) => setRole(v as UserRole)}>
              <SelectTrigger className="h-12 border-gray-200 focus:border-orange-300 focus:ring-orange-300">
                <div className="flex items-center gap-2">
                  <UserCircle className="w-5 h-5 text-gray-400" />
                  <SelectValue placeholder="Select your role" />
                </div>
              </SelectTrigger>
              <SelectContent className="max-h-80">
                {roles.map((r) => (
                  <SelectItem key={r.value} value={r.value}>
                    {r.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Submit Button */}
          <Button
            type="submit"
            disabled={isLoading}
            className="w-full h-12 bg-gradient-to-r from-slate-800 to-orange-300 hover:from-slate-700 hover:to-orange-400 text-white font-semibold rounded-lg transition-all duration-200 hover:shadow-lg hover:scale-[1.02] disabled:opacity-70"
          >
            {isLoading ? (
              <div className="flex items-center gap-2">
                <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>Signing in...</span>
              </div>
            ) : (
              'Sign In'
            )}
          </Button>


        </form>

        <div className="border-t border-gray-100 px-8 py-5">
          <button
            type="button"
            aria-expanded={showTestCredentials}
            onClick={() => setShowTestCredentials((visible) => !visible)}
            className="text-sm font-medium text-slate-700 underline decoration-orange-300 underline-offset-4 hover:text-orange-600"
          >
            {showTestCredentials ? 'Hide test credentials' : 'Show test credentials'}
          </button>
          {showTestCredentials && <div className="mt-4 max-h-72 space-y-3 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="text-xs text-slate-600">Original test passwords are shown while they still work. Changed passwords are not displayed.</p>
            {testCredentialsError && <p role="alert" className="text-xs text-red-700">{testCredentialsError}</p>}
            {!testCredentialsError && testCredentials.map((credential) => {
              const roleLabel = roles.find((item) => item.value === credential.role)?.label || credential.role;
              return <div key={credential.email} className="rounded-md border bg-white p-3 text-left">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-800">{roleLabel}</span>
                  {credential.status === 'original' && credential.password && <Button
                    type="button" size="sm" variant="outline"
                    onClick={() => { setEmail(credential.email); setPassword(credential.password!); setRole(credential.role); }}
                  >Use account</Button>}
                </div>
                <p className="break-all text-xs text-slate-600"><span className="font-medium">Email:</span> {credential.email}</p>
                <p className="break-all text-xs text-slate-600"><span className="font-medium">Password:</span> {credential.status === 'original' ? credential.password : 'Changed by user or Administrator'}</p>
              </div>;
            })}
          </div>}
        </div>

        {/* Footer */}
        <div className="px-8 pb-6 text-center">
          <button type="button" onClick={() => toast.info('Please contact your system administrator to reset your password.')} className="text-sm text-orange-300 hover:text-orange-400 transition-colors">Forgot your password?</button>
        </div>
      </div>

      {/* CSS Animations */}
      <style>{`
        @keyframes fade-in-up {
          from {
            opacity: 0;
            transform: translateY(20px) scale(0.95);
          }
          to {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }
        
        @keyframes shake {
          0%, 100% { transform: translateX(0); }
          10%, 30%, 50%, 70%, 90% { transform: translateX(-5px); }
          20%, 40%, 60%, 80% { transform: translateX(5px); }
        }
        
        .animate-fade-in-up {
          animation: fade-in-up 0.4s ease-out;
        }
        
        .animate-shake {
          animation: shake 0.3s ease-in-out;
        }
      `}</style>
    </div>
  );
}
