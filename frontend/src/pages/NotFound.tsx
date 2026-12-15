import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
      <div className="text-center max-w-sm">
        <p className="text-6xl font-bold text-brand-600">404</p>
        <h1 className="text-xl font-semibold text-slate-900 mt-3">Page not found</h1>
        <p className="text-sm text-slate-500 mt-1">The page you're looking for doesn't exist or has been moved.</p>
        <Link to="/" className="btn-primary mt-5 inline-flex">Go to dashboard</Link>
      </div>
    </div>
  );
}
