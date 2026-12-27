import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  ThemeToggle,
} from '../components/ui';

export function RegisterPage() {
  const { user, loading, signUp } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!loading && user) {
    return <Navigate to="/" replace />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setMessage(null);
    setSubmitting(true);

    const result = await signUp(email.trim(), password);
    setSubmitting(false);

    if (result.error) {
      setError(result.error);
      return;
    }

    if (result.needsEmailConfirmation) {
      setMessage(
        'Registration successful. Please check your email to confirm your account before signing in.'
      );
      return;
    }

    navigate('/', { replace: true });
  }

  return (
    <main className="flex min-h-screen flex-col bg-bg">
      <div className="flex justify-end p-4 sm:p-6">
        <ThemeToggle />
      </div>

      <div className="flex flex-1 items-center justify-center px-4 pb-8 sm:px-6 sm:pb-12">
        <Card className="w-full max-w-sm p-5 sm:p-8">
        <CardHeader className="mb-6">
          <div className="mb-3 flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-control bg-primary/15 text-sm font-bold text-primary">
              B
            </span>
            <span className="text-sm font-semibold tracking-tight text-fg">
              BreviWork
            </span>
          </div>
          <CardTitle className="heading-page">Create an account</CardTitle>
          <CardDescription className="text-secondary">
            Register with your email and password.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              id="email"
              label="Email"
              type="email"
              required
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />

            <Input
              id="password"
              label="Password"
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              hint="Minimum 6 characters."
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />

            {error && (
              <p className="rounded-control border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">
                {error}
              </p>
            )}

            {message && (
              <p className="rounded-control border border-success/30 bg-success/10 px-3 py-2 text-sm text-success">
                {message}
              </p>
            )}

            <Button type="submit" disabled={submitting} className="w-full">
              {submitting ? 'Creating account…' : 'Register'}
            </Button>
          </form>

          <p className="mt-5 text-center text-caption">
            Already have an account?{' '}
            <Link
              to="/login"
              className="inline-block py-1.5 font-medium text-primary hover:underline"
            >
              Sign in
            </Link>
          </p>
        </CardContent>
      </Card>
      </div>
    </main>
  );
}
