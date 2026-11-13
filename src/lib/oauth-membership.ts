/** Selecciona la porra de destino sin cambiar la política de entrada existente. */
export function selectOAuthMembership<T extends { group: { slug: string } }>(
  memberships: T[],
  targetSlug: string | null,
): T | null | undefined {
  return targetSlug
    ? memberships.find((membership) => membership.group.slug === targetSlug)
    : memberships.length === 1
      ? memberships[0]
      : null;
}
