// Every error leaves the API as { code, message, field? } so the client can show it as is.

export const fail = (statusCode, message, field) => Object.assign(new Error(message), { statusCode, field })

// Plain-language messages for schema validation failures, by field name
const fieldMessages = {
  handle: 'Handles are 3–20 characters: letters, numbers, dots, dashes or underscores.',
  password: 'Passwords need at least 6 characters.',
  text: 'A line needs 1–280 characters.',
  name: 'Collection names need 1–60 characters.',
  visibility: 'Visibility must be public or private.',
  reaction: "That reaction isn't one we know.",
}

export function errorHandler(err, req, reply) {
  if (err.validation) {
    const v = err.validation[0]
    const field = v.params?.missingProperty || v.instancePath.split('/')[1] || null
    const message = v.keyword === 'required' ? `Please fill in your ${field}.` : fieldMessages[field] || 'Some of the details are not valid.'
    return reply.code(400).send({ code: 'invalid', field, message })
  }
  const status = err.statusCode || 500
  if (status >= 500) {
    req.log.error(err)
    return reply.code(500).send({ code: 'server_error', message: 'Something went wrong on our side. Please try again.' })
  }
  reply.code(status).send({ code: err.code || 'error', message: err.message, ...(err.field && { field: err.field }) })
}
