import 'package:flutter/material.dart';

import '../core/app_logger.dart';
import '../core/failures.dart';
import 'payment_service.dart';

class CheckoutPage extends StatefulWidget {
  const CheckoutPage({super.key});

  @override
  State<CheckoutPage> createState() => _CheckoutPageState();
}

class _CheckoutPageState extends State<CheckoutPage> {
  final _service = PaymentService();
  late final Future<Cart> _cart = _service.loadCart();
  String _status = '';

  @override
  void initState() {
    super.initState();
    _service.loadCart().then((cart) {
      setState(() => _status = cart.summary);
    }).timeout(const Duration(seconds: 10)).catchError((Object e, StackTrace st) {
      appLogger.error('checkout.cart_load_failed', e, st);
      setState(() => _status = userMessageFor(e));
    });
    _service.paymentEvents.listen(
      (event) => setState(() => _status = event),
      onError: (Object e, StackTrace st) => appLogger.error('checkout.payment_events_failed', e, st),
    );
  }

  Future<void> _pay() async {
    try {
      await _service.charge(1000);
    } on AppFailure catch (failure, st) {
      appLogger.warn('checkout.charge_failed', failure, st);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(failure.userMessage)));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: FutureBuilder<Cart>(
        future: _cart,
        builder: (context, snapshot) {
          if (snapshot.hasError) {
            return const Text('Could not load your cart. Pull down to retry.');
          }
          return Column(
            children: [
              Text(_status),
              StreamBuilder<String>(
                stream: _service.paymentEvents,
                builder: (context, snapshot) => snapshot.hasError
                    ? const Text('Payment updates are unavailable right now.')
                    : Text(snapshot.data ?? ''),
              ),
              ElevatedButton(onPressed: _pay, child: const Text('Pay')),
            ],
          );
        },
      ),
    );
  }
}
