/** Plain-language versions of the errors people actually hit. */
export function friendly(error) {
  const m = String((error && (error.message || error.error_description)) || error || "");
  const rules = [
    [/invalid login credentials/i, "Wrong email or password."],
    [/email not confirmed/i, "Your email isn't verified yet. Use the link or code we sent you."],
    [/already registered|already been registered|user already exists/i, "An account with this email already exists. Log in instead."],
    [/token has expired|invalid.*(otp|token)|otp.*(expired|invalid)/i, "That code is wrong or has expired. Ask for a new one."],
    [/rate limit|too many|security purposes/i, "Too many tries. Please wait a minute and try again."],
    [/password should be at least|weak password|password is too/i, "Please choose a longer password (at least 8 characters)."],
    [/database error saving new user/i, "We couldn't create the account. Check your date of birth (and your parent's email if you're under 18)."],
    [/valid date of birth/i, "Please enter a valid date of birth."],
    [/parent'?s email/i, "Under 18: please enter a parent's email (different from yours)."],
    [/only an adult/i, "Only an adult (18 or older) can give consent."],
    [/could not find the function|schema cache|column .* does not exist/i, "The player portal isn't switched on yet: run supabase/schema_3_social.sql once in Supabase (SQL Editor)."],
    [/failed to fetch|networkerror|load failed/i, "Can't reach the server. Check your internet connection."],
    [/unable to validate email|invalid email|email address .* invalid/i, "That email address doesn't look right."],
  ];
  for (const [re, text] of rules) if (re.test(m)) return text;
  return m || "Something went wrong. Please try again.";
}

/** Age in whole years from a yyyy-mm-dd date, or null if it isn't a date. */
export function age(dob) {
  const d = new Date(dob);
  if (!dob || Number.isNaN(d.getTime())) return null;
  const now = new Date();
  let a = now.getFullYear() - d.getFullYear();
  if (now.getMonth() < d.getMonth() || (now.getMonth() === d.getMonth() && now.getDate() < d.getDate())) a--;
  return a;
}

export const today = () => new Date().toISOString().slice(0, 10);

/** 75 -> "1 h 15 min" */
export const hoursMinutes = m => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`);
