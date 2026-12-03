This project is my coursework on "Highly loaded order processing service with Event handler and CQRS".

It consists of 8 microservices, a message broker, and an api gateway with a request limiter.

The Api Gateway is a single entry point, if the user is authorized, it redirects the request further along the desired path, otherwise the user must first register/authenticate.

The card service is necessary so that the user has his own card in our system, on which he can deposit money and pay for orders.

The payment service is an intermediary between the card service and the order service, since it determines whether payment can be made or not (at this point in time, logic is lagging, and each transfer is allowed)

The order command service is responsible for the operations of creating orders based on the basket that should arrive (you cannot update/delete the order itself), because all changes must take place inside the basket (adding and deleting items)

The Catalog command service is responsible for the catalog of products that a particular seller has. You can add, modify, or delete products.

The order query service returns to the user all his orders from the cache, which is stored in Redis. Orders are cached from the Apache Kafka message broker 

The catalog retrieval service is responsible for receiving the seller's product catalog

The analytics service is designed for sellers and shows monthly statistics on purchases of their goods and profits.

Below is a diagram (rather high-level) of the service architecture.

<img width="624" height="602" alt="strukture" src="https://github.com/user-attachments/assets/3f0d1076-e1a4-47f3-b0ab-3f230bbd4d9d" />
