process.stdout.write(JSON.stringify({
    status: 'FAIL',
    payload: {
        reason: 'intentional fail status',
    },
}));
