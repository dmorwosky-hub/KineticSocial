export function getUserId(): string {
  let userId = localStorage.getItem("kinetic_user_id");
  if (!userId) {
    userId = crypto.randomUUID();
    localStorage.setItem("kinetic_user_id", userId);
  }
  return userId;
}
