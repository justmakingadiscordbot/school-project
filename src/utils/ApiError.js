// ApiError — throw this from services; the error middleware turns it into a clean JSON response.
class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

module.exports = ApiError;
