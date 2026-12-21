declare global {
  namespace Express {
    interface Request {
      xUser?: string;
    }
  }
}

export {};
