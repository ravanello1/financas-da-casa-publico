export class AuthenticationRequiredError extends Error {
  readonly status = 401;

  constructor() {
    super("Autenticação necessária.");
    this.name = "AuthenticationRequiredError";
  }
}

export class HouseholdAccessDeniedError extends Error {
  readonly status = 403;

  constructor() {
    super("Acesso à família negado.");
    this.name = "HouseholdAccessDeniedError";
  }
}

export class InvalidInviteError extends Error {
  readonly status = 400;

  constructor() {
    super("Convite inválido ou expirado.");
    this.name = "InvalidInviteError";
  }
}

export class InviteCreationError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "InviteCreationError";
    this.status = status;
  }
}
