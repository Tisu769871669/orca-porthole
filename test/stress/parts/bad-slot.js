export default { id: 'bad-slot', scope: 'chat', needs: ['moment'], view: ({ moment }) => ({ now: moment.name }) };
