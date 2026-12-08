import 'package:flutter/material.dart';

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
    // VIOLATION flutter/01: .then without catchError or onError
    _service.loadCart().then((cart) {
      setState(() => _status = cart.summary);
    });
    // VIOLATION flutter/02: listen without onError
    _service.paymentEvents.listen((event) {
      setState(() => _status = event);
    });
  }

  Future<void> _pay() async {
    try {
      await _service.charge(1000);
    } catch (e) {
      // VIOLATION flutter/06: print used as the error log
      print('charge failed: $e');
      // VIOLATION flutter/05: raw exception text shown to the user
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: FutureBuilder<Cart>(
        future: _cart,
        builder: (context, snapshot) {
          if (snapshot.hasError) {
            // VIOLATION flutter/05: raw error object rendered
            return Text(snapshot.error.toString());
          }
          return Column(
            children: [
              Text(_status),
              // VIOLATION flutter/02: async builder never inspects snapshot errors
              StreamBuilder<String>(
                stream: _service.paymentEvents,
                builder: (context, snapshot) => Text(snapshot.data ?? ''),
              ),
              ElevatedButton(onPressed: _pay, child: const Text('Pay')),
            ],
          );
        },
      ),
    );
  }
}
