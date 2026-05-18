import { AlertCircle } from "lucide-react";
import { Link } from "react-router-dom";

export default function NotFound() {
  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-gray-50 dark:bg-zinc-950 p-4">
      <div className="w-full max-w-md mx-auto rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 shadow-sm">
        <div className="flex items-center gap-3 mb-3">
          <AlertCircle className="h-8 w-8 text-red-500 shrink-0" />
          <h1 className="text-2xl font-bold text-gray-900 dark:text-zinc-100">
            404 — Page Not Found
          </h1>
        </div>
        <p className="text-sm text-gray-600 dark:text-zinc-400 mb-4">
          Yeh page exist nahi karta ya hata diya gaya hai.
        </p>
        <Link
          to="/"
          className="inline-block rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-sm font-medium px-4 py-2 transition"
        >
          Home par jao
        </Link>
      </div>
    </div>
  );
}
