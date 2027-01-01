"""What everybody says. A line per string, grouped by what it answers:

select   the player clicked the unit          move     a move order
attack   an attack or attack-move             work     collect scrap, repair
ready    it has just been built               annoyed  clicked again and again

Every unit needs select, move and ready. Whoever has a weapon needs attack, whoever can work needs work.
No line may suggest that attacking is the way to win, and none may come from another game.
"""

# speaker: (voice of the model, speed, sound of the radio)
CONSORTIUM = {
    'rifle': (('bm_lewis', 1.08, 'clean'), {
        'select': ['Security team.', 'On the clock.', 'Badge number?'],
        'move': ['Walking there.', 'On our way.', 'Noted. Moving.'],
        'attack': ['Escorting them out.', 'Weapons free.', 'They have no appointment.'],
        'ready': ['Security, reporting for work.'],
        'annoyed': ['This is not in my contract.', 'Please file a ticket.'],
    }),
    'missile': (('bf_emma', 1.05, 'clean'), {
        'select': ['Missile team.', 'Tube loaded.', 'Mind the back end.'],
        'move': ['Carrying the heavy part.', 'Moving up.', 'Lifting with the knees.'],
        'attack': ['Special delivery.', 'Target locked.', 'Signature required.'],
        'ready': ['Missile team, ready to deliver.'],
        'annoyed': ['It is pointing at something. Careful.', 'We only have so many of these.'],
    }),
    'engineer': (('bf_isabella', 1.05, 'clean'), {
        'select': ['Engineer here.', 'What broke?', 'I have the manual.'],
        'move': ['Bringing the toolbox.', 'On my way.', 'Right. Coming.'],
        'work': ['I will fix that.', 'Have you tried turning it off?', 'Only a loose cable.'],
        'ready': ['Engineer, fully certified.'],
        'annoyed': ['That is not a button.', 'I charge by the hour, you know.'],
    }),
    'buggy': (('bf_alice', 1.15, 'clean'), {
        'select': ['Scout here.', 'Eyes open.', 'Fully charged.'],
        'move': ['Off I go.', 'Already gone.', 'Taking the scenic route.'],
        'attack': ['Keeping them busy.', 'Got them in sight.', 'Quick visit.'],
        'ready': ['Scout Buggy, battery full.'],
        'annoyed': ['Do you want the range, or the speed?', 'You are draining my battery.'],
    }),
    'carrier': (('bm_daniel', 1.05, 'clean'), {
        'select': ['Carrier here.', 'Engine warm.', 'All aboard.'],
        'move': ['Rolling.', 'Setting off.', 'Next stop, over there.'],
        'attack': ['Cannon ready.', 'Clearing the road.', 'Mind the noise.'],
        'ready': ['Wheeled Carrier, in service.'],
        'annoyed': ['No, there is no trailer socket.', 'This is not a bus.'],
    }),
    'tank': (('bm_george', 1.0, 'clean'), {
        'select': ['Hybrid tank.', 'Low emissions. Mostly.', 'Standing by.'],
        'move': ['Switching to electric.', 'Heavy load, coming through.', 'Tracks turning.'],
        'attack': ['Barrel is warm.', 'Loud and clear.', 'That is within budget.'],
        'ready': ['Hybrid Tank, two engines, one opinion.'],
        'annoyed': ['Forty tons. Please stop tapping.', 'I do have a parking brake.'],
    }),
    'hauler': (('bm_fable', 1.05, 'clean'), {
        'select': ['Hauler.', 'Empty or full?', 'Recycling department.'],
        'move': ['Unpaid detour. Fine.', 'Driving.', 'Beep. Beep. Beep.'],
        'work': ['Scrap is money.', 'One man\'s wreck.', 'Sorting it properly.'],
        'ready': ['Hauler, ready for the dirty work.'],
        'annoyed': ['Nobody ever selects the tank this often.', 'I pay for this war, you know.'],
    }),
    'drone': (('af_sky', 1.1, 'robot'), {
        'select': ['Drone ready.', 'Rotors idle.', 'Waiting for input.'],
        'move': ['Route set.', 'Airborne.', 'Recalculating.'],
        'attack': ['Target received.', 'One package.', 'Confirmed.'],
        'ready': ['Strike Drone, calibrated.'],
        'annoyed': ['Error. Too much attention.', 'Please rate this flight.'],
    }),
    'jammer': (('bf_lily', 1.05, 'clean'), {
        'select': ['Jammer here.', 'Can you hear me? Good.', 'All channels.'],
        'move': ['Moving the antenna.', 'Changing frequency.', 'Carefully now.'],
        'attack': ['Turning up the noise.', 'No more reception.', 'Silence, please.'],
        'ready': ['Jammer, on the air.'],
        'annoyed': ['You are breaking up.', 'I could jam this channel, too.'],
    }),
    'railTank': (('am_onyx', 0.98, 'clean'), {
        'select': ['Rail Tank.', 'Capacitors full.', 'I see far.'],
        'move': ['Slowly. Expensive.', 'Relocating the bill.', 'Moving into position.'],
        'attack': ['Charging the rail.', 'One shot. One invoice.', 'Hold your ears.'],
        'ready': ['Rail Tank. Do not ask what it costs.'],
        'annoyed': ['Every click costs a megawatt.', 'I was asleep. So was the capacitor.'],
    }),
    'swarm': (('af_sky', 1.05, 'swarm'), {
        'select': ['We are twelve.', 'Swarm listening.', 'All of us?'],
        'move': ['We go.', 'Together.', 'Formation. More or less.'],
        'attack': ['We see it.', 'All at once.', 'It cannot count us.'],
        'ready': ['The swarm is awake.'],
        'annoyed': ['We took a vote. Stop that.', 'Number seven is ticklish.'],
    }),
}

ASSEMBLY = {
    'rifle': (('am_michael', 1.1, 'rough'), {
        'select': ['Neighbourhood watch.', 'Yeah, we are here.', 'Who is asking?'],
        'move': ['All right, walking.', 'Going, going.', 'Sure thing.'],
        'attack': ['Let us have a word with them.', 'Heads down, go.', 'They started it.'],
        'ready': ['Volunteers, ready.'],
        'annoyed': ['We could vote on that.', 'I left a warm kitchen for this.'],
    }),
    'missile': (('af_bella', 1.08, 'rough'), {
        'select': ['Missiles here.', 'Got two left.', 'Built it myself.'],
        'move': ['Hauling it over.', 'Heavy, but fine.', 'Coming, coming.'],
        'attack': ['This one is on the house.', 'Fire in the hole.', 'Bye bye, paint job.'],
        'ready': ['Missile team, made in a garage.'],
        'annoyed': ['Do not shake it.', 'The instructions were in Italian.'],
    }),
    'engineer': (('af_kore', 1.08, 'rough'), {
        'select': ['Got a wrench.', 'Something smoking?', 'Hey, what is up?'],
        'move': ['Grabbing the tape.', 'Be right there.', 'On it.'],
        'work': ['Good as new. Almost.', 'Tape fixes everything.', 'Who wired this?'],
        'ready': ['Engineer. Self taught.'],
        'annoyed': ['I can fix that finger, too.', 'Coffee first. Then we talk.'],
    }),
    'buggy': (('am_puck', 1.15, 'rough'), {
        'select': ['Scout!', 'Wheels ready.', 'Where to?'],
        'move': ['Watch this.', 'Hold on tight.', 'Dust is coming.'],
        'attack': ['Drive by hello.', 'Poking the bear.', 'I see them!'],
        'ready': ['Buggy is up. No doors, no problem.'],
        'annoyed': ['Easy! I just washed it.', 'Are we there yet?'],
    }),
    'carrier': (('am_fenrir', 1.08, 'rough'), {
        'select': ['Carrier.', 'Used to be a bus.', 'Talk to me.'],
        'move': ['Here we go.', 'Shifting gears.', 'Rolling out the bus.'],
        'attack': ['Autocannon is up.', 'Making some room.', 'Knock knock.'],
        'ready': ['Carrier is ready. Tickets, please.'],
        'annoyed': ['Do not talk to the driver.', 'Every stop, huh?'],
    }),
    'raider': (('af_sarah', 1.12, 'rough'), {
        'select': ['Raider.', 'Four on the rack.', 'Keep it quick.'],
        'move': ['Fast lane.', 'Blink and you miss it.', 'Going round the side.'],
        'attack': ['Four presents.', 'Hit and run. Mostly run.', 'From over here is fine.'],
        'ready': ['Raider ready. Thin skin, big heart.'],
        'annoyed': ['I said quick.', 'Careful, the paint is the armour.'],
    }),
    'hauler': (('am_onyx', 1.05, 'rough'), {
        'select': ['Hauler, yeah?', 'Smells like money.', 'What do you need?'],
        'move': ['Taking the long way.', 'I drive, you pay.', 'Okay, boss.'],
        'work': ['Finders, keepers.', 'That is a good wreck.', 'Nothing gets wasted.'],
        'ready': ['Hauler is here. Hide the copper.'],
        'annoyed': ['You touch it, you buy it.', 'I am on my break.'],
    }),
    'swarmTruck': (('am_liam', 1.08, 'rough'), {
        'select': ['Swarm Truck.', 'They are getting restless.', 'Six in the back.'],
        'move': ['Do not wake them.', 'Moving the hive.', 'Slow over the bumps.'],
        'attack': ['Off you go, little ones.', 'Opening the hatch.', 'They only fly once.'],
        'ready': ['Swarm Truck. It hums.'],
        'annoyed': ['Now you woke them.', 'I gave them all names.'],
    }),
    'jammer': (('af_nova', 1.08, 'rough'), {
        'select': ['Jammer. Hello?', 'Pirate radio.', 'Tuning in.'],
        'move': ['Taking the show on the road.', 'New spot, same noise.', 'Packing the antenna.'],
        'attack': ['This one goes out to the drones.', 'Turn it up.', 'And now, static.'],
        'ready': ['Jammer is live, and very loud.'],
        'annoyed': ['No requests, please.', 'You are listening to nothing.'],
    }),
    'batteryTruck': (('am_eric', 1.05, 'rough'), {
        'select': ['Battery Truck.', 'Need a jump start?', 'Still got some juice.'],
        'move': ['Unplugging.', 'Bringing the power.', 'Mind the cable.'],
        'ready': ['Battery Truck, charged and cheerful.'],
        'annoyed': ['That was a small shock. Sorry.', 'I am positive. And negative.'],
    }),
}

# The announcer. The names are those of `AlertKind` in src/sim/world.ts, and a few moments of the match itself.
# A line for one building or unit is called `buildingDone.solarField`.
BUILDINGS = {
    'switchyard': 'Switchyard', 'gridNode': 'Grid Node', 'windTurbine': 'Wind Turbine', 'solarField': 'Solar Field',
    'batteryHall': 'Battery Hall', 'hydrogenPlant': 'Hydrogen Plant', 'gasPlant': 'Gas Plant', 'fuelOutpost': 'Oil Outpost',
    'gridLink': 'Grid Link', 'salvageYard': 'Salvage Yard', 'barracks': 'Barracks', 'vehicleWorks': 'Vehicle Works',
    'dataCentre': 'Data Centre', 'swarmHangar': 'Swarm Hangar', 'dronePad': 'Drone Pad', 'sensorMast': 'Sensor Mast',
    'gunTurret': 'Gun Turret', 'laser': 'Laser',
    # What the fuelOutpost is called on a map with gas instead of oil.
    'fuelOutpostOnGas': 'Fracking Site',
}
ANNOUNCER = (('af_heart', 1.0, 'announcer'), {
    'start': ['Grid online. Good luck.', 'Welcome back. The sun is up.'],
    'baseAttack': ['We are under attack.', 'The base is under attack.'],
    'unitAttack': ['Units under fire.'],
    'haulerAttack': ['Hauler under attack.'],
    'buildingLost': ['Building lost.', 'We have lost a building.'],
    'buildingDone': ['Building ready.'],
    **{f'buildingDone.{key}': [f'{name} online.'] for key, name in BUILDINGS.items()},
    'shortage': ['Power shortage. Buildings are switching off.', 'Demand is higher than supply.'],
    'blackout': ['Blackout in part of the base.'],
    'cloudsComing': ['Clouds are coming.', 'Clouds on the way. Less sun, more wind.'],
    'cloudsEarly': ['Forecast. Clouds ahead.'],
    'cloudsGone': ['The sky is clearing.'],
    'nightComing': ['Night is falling. Solar output will drop.', 'It is getting dark. Check the batteries.'],
    'dayComing': ['The sun is coming up.'],
    'hackReady': ['Cyber attack ready.'],
    'hacked': ['Cyber attack. One of our buildings is off.'],
    'enemyCharging': ['Warning. The enemy is halfway to a Grid Lockdown.'],
    'blocked': ['Something is in the way.'],
    'noFuel': ['Gas Plant is out of fuel.'],
    'lockdownStart': ['Grid Lockdown running. Hold the charge.'],
    'lockdownStop': ['Grid Lockdown interrupted.'],
    'enemyLockdown': ['Warning. The enemy has started a Grid Lockdown.'],
    'enemyLockdownStop': ['The enemy Lockdown is broken.'],
    'unitLimit': ['Unit limit reached.'],
    'scrapLow': ['Scrap is running out.'],
    'unitReady': ['Unit ready.'],
    'credits': ['Not enough Credits.', 'We cannot afford that.'],
    'won': ['Victory. The grid is ours.'],
    'lost': ['Defeat. Lights out.'],
})

SETS = {'consortium': CONSORTIUM, 'assembly': ASSEMBLY, 'announcer': {'announcer': ANNOUNCER}}
