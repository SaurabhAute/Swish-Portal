function activeUserFilter() {
  return { isDisabled: { $ne: true } };
}

module.exports = { activeUserFilter };
